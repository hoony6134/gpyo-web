import { trusteeKeygen } from 'gpyo-crypto';

import { thresholdKeyId } from './escrow';

/** 개표 위원이 내려받아 보관하는 비밀키 파일. 서버로 보내지 않는다. */
export type TrusteeKeyFile = {
  format: 'gpyo-trustee-key/v1';
  electionId: string;
  index: number;
  /** 비밀키 */
  x: string;
  /** 공개키 (어느 선거·몇 번째 위원의 키인지 맞춰 보는 데 쓴다) */
  h: string;
};

export type TrusteePublic = { h: string; pok: { c: string; z: string } };

/** [개표 위원의 기기] 키 쌍을 만든다. `file` 은 내려받고, `pub` 만 서버에 낸다. */
export function generateTrusteeKey(
  electionId: string,
  index: number,
): { file: TrusteeKeyFile; pub: TrusteePublic } {
  const { x, pub } = trusteeKeygen(electionId, index);
  return { file: { format: 'gpyo-trustee-key/v1', electionId, index, x, h: pub.h }, pub };
}

export const keyFileName = (file: Pick<TrusteeKeyFile, 'electionId' | 'index'>) =>
  `gpyo-trustee-key-${file.electionId}-${file.index}.json`;

/** 올린 비밀키 파일을 읽고, 이 선거·이 위원의 키가 맞는지 확인한다. */
export function parseKeyFile(
  text: string,
  expect: { electionId: string; trustees: { h: string }[] },
): TrusteeKeyFile {
  let v: Partial<TrusteeKeyFile>;
  try {
    v = JSON.parse(text) as Partial<TrusteeKeyFile>;
  } catch {
    throw new Error('비밀키 파일을 읽지 못했어요.');
  }
  const hex = /^[0-9a-f]{64}$/;
  if ((v as { format?: string } | null)?.format === 'gpyo-trustee-secret/v1')
    throw new Error(
      '문턱 방식 선거의 비밀 파일이에요. 이 선거는 전원 방식이라 이 파일을 쓸 수 없어요.',
    );
  if (
    v?.format !== 'gpyo-trustee-key/v1' ||
    typeof v.electionId !== 'string' ||
    !Number.isInteger(v.index) ||
    !hex.test(v.x ?? '') ||
    !hex.test(v.h ?? '')
  )
    throw new Error('선거관리시스템의 개표 위원 비밀키 파일이 아니에요.');
  if (v.electionId !== expect.electionId) throw new Error('다른 선거의 비밀키 파일이에요.');
  if (expect.trustees[v.index!]?.h !== v.h)
    throw new Error('이 선거에 등록된 공개키와 맞지 않는 파일이에요.');
  return v as TrusteeKeyFile;
}

/**
 * 문턱 방식의 개표 위원이 (권하지 않지만) 내려받아 보관하는 비밀 파일. 서버로 보내지 않는다.
 * 전원 방식의 비밀키 파일과 format 이 달라서 한쪽을 다른 쪽으로 읽을 수 없다.
 */
export type TrusteeSecretFile = {
  format: 'gpyo-trustee-secret/v1';
  electionId: string;
  index: number;
  /** 키 절차에 쓰는 32바이트 비밀 */
  secret: string;
  /** 비밀의 식별값. 파일이 상하지 않았는지와 맡겨 둔 것과 같은 비밀인지 맞춰 보는 데 쓴다 */
  keyId: string;
};

export async function secretFileOf(
  electionId: string,
  index: number,
  secret: string,
): Promise<TrusteeSecretFile> {
  return {
    format: 'gpyo-trustee-secret/v1',
    electionId,
    index,
    secret,
    keyId: await thresholdKeyId(secret),
  };
}

export const secretFileName = (file: Pick<TrusteeSecretFile, 'electionId' | 'index'>) =>
  `gpyo-trustee-secret-${file.electionId}-${file.index}.json`;

/**
 * 올린 비밀 파일을 읽고, 이 선거와 이 위원 번호의 것인지 확인한다.
 * 이 비밀이 키 절차에 실제로 쓴 것인지는 부르는 쪽이 절차의 기록과 맞춰 본다(ceremony.ts 의 secretMatchesCeremony).
 */
export async function parseSecretFile(
  text: string,
  expect: { electionId: string; index: number },
): Promise<TrusteeSecretFile> {
  let v: Partial<TrusteeSecretFile> & { format?: string };
  try {
    v = JSON.parse(text) as Partial<TrusteeSecretFile>;
  } catch {
    throw new Error('비밀 파일을 읽지 못했어요.');
  }
  const hex = /^[0-9a-f]{64}$/;
  if ((v as { format?: string } | null)?.format === 'gpyo-trustee-key/v1')
    throw new Error(
      '전원 방식 선거의 비밀키 파일이에요. 이 선거는 문턱 방식이라 이 파일을 쓸 수 없어요.',
    );
  if (
    v?.format !== 'gpyo-trustee-secret/v1' ||
    typeof v.electionId !== 'string' ||
    !Number.isInteger(v.index) ||
    !hex.test(v.secret ?? '') ||
    !hex.test(v.keyId ?? '')
  )
    throw new Error('선거관리시스템의 개표 위원 비밀 파일이 아니에요.');
  if (v.electionId !== expect.electionId) throw new Error('다른 선거의 비밀 파일이에요.');
  if (v.index !== expect.index)
    throw new Error(
      `${v.index! + 1}번 위원의 비밀 파일이에요. 나는 ${expect.index + 1}번 위원이에요.`,
    );
  if ((await thresholdKeyId(v.secret!)) !== v.keyId)
    throw new Error('비밀 파일이 상했어요. 파일 안의 비밀과 식별값이 맞지 않아요.');
  return v as TrusteeSecretFile;
}
