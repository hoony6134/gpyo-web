import {
  auditBallot,
  castVote,
  checkToken,
  issuerKey,
  newToken,
  receiptOf,
  token as blindToken,
  tokenMessage,
} from 'gpyo-crypto';

import { HttpError, isHttpError } from '@/common/lib';
import { bytesToHex, hexToBytes } from '@/common/utils';

import { type BoxClient } from './box-client';
import { type ElectionApi } from './election-api';
import { type Choice } from './ranked';
import { type ElectionJson, type StoredReceipt, type VotingToken } from './types';
import { type VoteStore } from './vote-store';

// 투표 흐름의 순서와 저장 규칙만 여기에 둔다. 암호 연산은 전부 gpyo-crypto 가 한다.

/** 제출 전의 표. 메모리에만 둔다. `opening` 은 "표 열어 보기"에만 쓰고 제출하지 않는다. */
export type PreparedBallot = {
  /** 문항별 선택. 순위 선택 문항은 순위대로 적은 후보 번호다. */
  choices: Choice[];
  ballot: string;
  receipt: string;
  opening: string[][];
};

/** "표 열어 보기"의 결과. `record` 는 독립 도구로 다시 확인할 수 있게 내려받는 내용이다. */
export type BallotAudit = {
  ok: boolean;
  /** 열어 본(그래서 버리는) 표의 검증 코드 */
  receipt: string;
  record: {
    format: 'gpyo-audit/v1';
    election: ElectionJson;
    /**
     * 열어 본 표의 검증 코드. 열지 낼지 고르기 전에 화면에 보여 준 값이다.
     * 독립 도구는 이 값이 ballot 의 SHA-256 과 같은지, 유권자가 미리 적어 둔 값과 같은지 확인한다.
     */
    receipt: string;
    ballot: string;
    choices: Choice[];
    opening: string[][];
  };
};

/** 이미 투표권을 받았는데 이 기기에 저장된 투표권이 없는 경우 */
export class TokenUnavailableError extends Error {
  constructor() {
    super('이미 투표권을 받았지만 이 기기에 저장된 투표권이 없어요.');
    this.name = 'TokenUnavailableError';
  }
}

/**
 * 투표권을 받는다.
 * 1) 32바이트 토큰을 뽑고 2) 가려서(blind) 3) 발급 서비스에 가려진 값만 보내고 4) 가림을 벗긴다(finalize).
 * 완성된 토큰과 서명만 저장한다. 가림 역원(inv)은 이 함수 안에서만 산다.
 * 저장소는 지금 로그인한 사용자의 것만 돌려준다. 같은 기기에 남아 있는 다른 사람의 투표권은 쓰지 않는다.
 */
export async function issueVotingToken(deps: {
  election: ElectionJson;
  api: Pick<ElectionApi, 'issueToken'>;
  store: VoteStore;
}): Promise<VotingToken> {
  const { election, api, store } = deps;
  // 받은 투표권을 저장할 곳(사용자)을 모르면 요청하지 않는다. 받고 나서 잃어버리면 다시 받을 수 없다.
  if (!store.hasOwner())
    throw new Error('로그인한 사용자를 확인하지 못했어요. 다시 로그인해 주세요.');
  const saved = store.getToken(election.id);
  if (saved) return saved;

  const pk = issuerKey(election);
  const token = newToken();
  const msg = tokenMessage(election.id, token);
  const { blinded, inv } = blindToken.blind(pk, msg);

  let blindSig: string;
  try {
    ({ blindSig } = await api.issueToken(election.id, bytesToHex(blinded)));
  } catch (e) {
    if (isHttpError(e, 409)) {
      // 서버가 "이 사용자는 이미 받았다"고 했다. 사용자를 구분하지 않던 옛 저장분이 이 선거의 발급 키로
      // 서명된 것이면 이 사용자의 것으로 옮겨 쓴다(판올림 전에 받아 둔 투표권을 잃지 않게).
      const legacy = store.adoptLegacy(election.id, (t) =>
        checkToken(election, t.token, t.signature),
      );
      if (legacy) return legacy;
      throw new TokenUnavailableError();
    }
    throw e;
  }
  // finalize 는 서명이 유효하지 않으면 예외를 던진다(발급 서비스가 엉뚱한 값을 돌려준 경우)
  const signature = bytesToHex(blindToken.finalize(pk, msg, hexToBytes(blindSig), inv));
  const issued = { token, signature };
  store.setToken(election.id, issued);
  return issued;
}

/** 문항별 선택으로 표를 만든다. */
export function prepareBallot(
  election: ElectionJson,
  token: VotingToken,
  choices: Choice[],
): PreparedBallot {
  const { ballot, receipt, opening } = castVote(election, token.token, choices);
  return {
    choices: choices.map((c) => (typeof c === 'number' ? c : [...c])),
    ballot,
    receipt,
    opening,
  };
}

/**
 * 제출 전 감사("표 열어 보기"). 암호화에 쓴 난수를 공개해, 이 표가 정말 고른 대로 만들어졌는지 확인한다.
 * 열어 본 표는 비밀이 아니므로 제출하면 안 된다. 호출한 쪽은 반드시 `prepareBallot` 으로 새 표를 만든다.
 *
 * 이 확인이 뜻을 가지려면 앱이 표를 먼저 만들어 그 검증 코드를 화면에 보여 준 다음에 유권자가 "열어 볼지, 낼지"를
 * 골라야 한다. 그래야 앱이 어느 쪽이 될지 모르는 채로 표를 정해야 한다. 그래서 기록에 그 검증 코드를 함께 담는다.
 */
export function auditPreparedBallot(election: ElectionJson, prepared: PreparedBallot): BallotAudit {
  return {
    ok: auditBallot(election, prepared.ballot, prepared.choices, prepared.opening),
    receipt: prepared.receipt,
    record: {
      format: 'gpyo-audit/v1',
      election,
      receipt: prepared.receipt,
      ballot: prepared.ballot,
      choices: prepared.choices,
      opening: prepared.opening,
    },
  };
}

/**
 * 표를 투표함에 낸다. 보내는 것은 토큰, 서명, 표뿐이다(`opening` 과 선택 내용은 보내지 않는다).
 * 투표함이 돌려준 검증 코드가 내가 계산한 값과 다르면 받아들이지 않는다.
 * 다시 투표할 수 없는 선거(allowRevote 가 아님)에서는 낸 뒤에 투표권을 이 기기에서 지운다. 더 쓸 일이 없고,
 * 남겨 두면 기기를 본 사람이 게시판의 어느 기록이 이 사람의 표인지 알 수 있다.
 */
export async function submitBallot(deps: {
  electionId: string;
  boxUrl: string;
  box: Pick<BoxClient, 'submitBallot'>;
  token: VotingToken;
  prepared: PreparedBallot;
  store: VoteStore;
  /** 다시 투표할 수 있는 선거인지. 그렇지 않으면 낸 뒤에 투표권을 지운다 */
  allowRevote?: boolean;
  /** 제출 전에 화면에 보여 준 검증 코드. 주면 낼 표가 바로 그 표일 때만 낸다 */
  shownReceipt?: string;
}): Promise<StoredReceipt> {
  const { electionId, boxUrl, box, token, prepared, store } = deps;
  if (deps.shownReceipt !== undefined && deps.shownReceipt !== receiptOf(prepared.ballot))
    throw new Error('화면에 보여 드린 표와 낼 표가 달라요. 제출하지 않았어요.');
  const accepted = await box.submitBallot(boxUrl, electionId, {
    token: token.token,
    signature: token.signature,
    ballot: prepared.ballot,
  });
  if (accepted.receipt !== receiptOf(prepared.ballot))
    throw new HttpError(502, 'RECEIPT_MISMATCH', '투표함이 돌려준 검증 코드가 내 표와 달라요.');
  const stored: StoredReceipt = {
    receipt: accepted.receipt,
    revision: accepted.revision,
    chainHash: accepted.chainHash,
  };
  store.setReceipt(electionId, stored);
  if (!deps.allowRevote) store.dropToken(electionId);
  return stored;
}
