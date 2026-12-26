import { electionPublicKey } from 'gpyo-crypto';

import { bytesToHex } from '@/common/utils';

import { canonicalJson } from './board';
import { type ElectionJson } from './types';
import { type KeyValueStore } from './vote-store';

/**
 * 선거 지문 F (16진 64자): SHA-256("gpyo/election|" + 선거 정의의 정본 표기).
 * 문항, 선택지, 투표권 발급 키, 개표 위원 키(또는 키 절차의 기록), 다시 투표 허용 여부가 모두 들어간다.
 * 정본 표기는 gpyo-api 의 canonicalJson 과 같다. 해시는 브라우저의 Web Crypto 가 계산한다.
 * gpyo-crypto 가 electionFingerprint 를 내보내게 되면 그것으로 바꾼다.
 */
export async function electionFingerprint(election: ElectionJson): Promise<string> {
  const data = new TextEncoder().encode(`gpyo/election|${canonicalJson(election)}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * 이 기기가 선거마다 처음 본 선거 지문을 기억한다(공개된 값이고 누구의 것인지와 상관없다).
 * 확정된 선거 정의는 바뀌지 않으므로, 나중에 다른 지문이 오면 서버가 다른 정의를 준 것이다.
 */
export function createPinStore(storage: KeyValueStore) {
  const key = (id: string) => `gpyo.v2.pin.${encodeURIComponent(id)}`;
  return {
    /** 처음 보면 기억하고 'new', 기억한 값과 같으면 'same', 다르면 'changed'. 기억한 값은 바꾸지 않는다. */
    check(id: string, fingerprint: string): 'new' | 'same' | 'changed' {
      let seen: string | null;
      try {
        seen = storage.getItem(key(id));
      } catch {
        seen = null;
      }
      if (seen) return seen === fingerprint ? 'same' : 'changed';
      try {
        storage.setItem(key(id), fingerprint);
      } catch {
        // 저장소를 쓸 수 없으면 기억하지 못할 뿐이다
      }
      return 'new';
    },
  };
}

export type PinStore = ReturnType<typeof createPinStore>;

/** 유권자와 위원이 공고와 견줄 값들. 모두 서버가 준 글자가 아니라 선거 정의에서 이 기기가 계산한 것이다. */
export type ElectionSeal = {
  /** 표를 잠그는 데 실제로 쓰는 선거 공개키 (16진 64자). 계산하지 못했으면 null */
  key: string | null;
  /** 선거 지문 F (16진 64자) */
  fingerprint: string;
  /** 투표나 복호화를 멈춰야 하는 까닭. 없으면 null */
  problem: string | null;
};

/**
 * 암호화에 쓸 선거 정의에서 선거 공개키와 선거 지문을 계산하고, 믿을 수 없는 점이 있는지 본다.
 *   - 개표 위원 키의 증명이 틀려 선거 공개키를 계산할 수 없다
 *   - 서버가 따로 알려 준 선거 공개키(apiKey)가 정의에서 계산한 값과 다르다
 *   - 이 기기가 전에 본 선거 지문과 다르다
 */
export async function sealElection(
  election: ElectionJson,
  apiKey: string | null | undefined,
  pins?: PinStore,
): Promise<ElectionSeal> {
  const fingerprint = await electionFingerprint(election);
  let key: string | null = null;
  try {
    key = electionPublicKey(election);
  } catch {
    return {
      key,
      fingerprint,
      problem: '선거 정보에 든 개표 위원 키가 올바르지 않아요.',
    };
  }
  if (apiKey && apiKey.toLowerCase() !== key)
    return {
      key,
      fingerprint,
      problem: '서버가 알려 준 선거 공개키가 선거 정보에서 다시 계산한 값과 달라요.',
    };
  if (pins?.check(election.id, fingerprint) === 'changed')
    return {
      key,
      fingerprint,
      problem: '선거 정보가 이 기기에서 처음 본 것과 달라요.',
    };
  return { key, fingerprint, problem: null };
}
