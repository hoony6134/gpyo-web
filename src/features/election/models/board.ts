import { countedBallots, trusteeDecrypt, verifyBoard } from 'gpyo-crypto';

import { type BoardJson, type ElectionResult, type ShareJson } from './types';

export type BoardExpectation = {
  electionId: string;
  /** api 가 공표한 결과. 있으면 게시판에서 다시 계산한 값과 맞춰 본다. */
  result?: Pick<ElectionResult, 'counts' | 'electorate' | 'issued' | 'ballots' | 'boardHeadHash'>;
};

export type BoardReport =
  | {
      ok: true;
      /** 다시 계산한 득표 [문항][선택지]. 아직 개표 전이면 null (체인·투표권·증명만 확인함) */
      counts: number[][] | null;
      /** 게시판 기록 수 */
      entries: number;
      /** 집계에 들어간 표 수(토큰마다 마지막 표) */
      counted: number;
      headHash: string | null;
      /** 공표된 결과와 견준 값. 결과가 없으면 null */
      published: { electorate: number; issued: number } | null;
    }
  | { ok: false; reason: string };

/**
 * 게시판 전체를 이 브라우저에서 다시 검증한다(gpyo-crypto 의 verifyBoard).
 * 체인, 투표권 서명, 표의 증명, 위원의 복호화 증명, 발표된 득표를 모두 확인한다.
 * 개표 전의 게시판은 득표 없이 기록만 확인한다.
 */
export function checkBoard(board: BoardJson, expect: BoardExpectation): BoardReport {
  try {
    if (board?.election?.id !== expect.electionId) throw new Error('다른 선거의 게시판이에요.');
    // 개표 전에는 득표가 없으므로 기록(체인, 투표권 서명, 표의 증명)만 확인한다
    const counts = board.tally ? verifyBoard(board) : (countedBallots(board), null);
    const entries = board.entries.length;
    const counted = new Set(board.entries.map((e) => e.token)).size;
    const headHash = entries ? board.entries[entries - 1].chainHash : null;
    // 취소·미개표 종결·무효 처리 공고에는 득표가 없다. 그때는 견줄 결과가 없는 것으로 본다.
    const given = expect.result;
    const r =
      given && given.counts !== null && given.issued !== null && given.electorate !== null
        ? { ...given, issued: given.issued, electorate: given.electorate }
        : undefined;
    if (r && !counts) throw new Error('결과는 공표됐는데 게시판에는 개표 기록이 없어요.');
    if (r) {
      if (JSON.stringify(r.counts) !== JSON.stringify(counts))
        throw new Error('공표된 득표와 게시판에서 다시 계산한 득표가 달라요.');
      if (r.boardHeadHash && headHash && r.boardHeadHash !== headHash)
        throw new Error('공표된 게시판 끝 값과 내려받은 게시판의 끝 값이 달라요.');
      if (!(counted <= r.issued && r.issued <= r.electorate))
        throw new Error(
          `표 수가 맞지 않아요. 표 ${counted} · 발급 ${r.issued} · 선거인 ${r.electorate}`,
        );
    }
    return {
      ok: true,
      counts,
      entries,
      counted,
      headHash,
      published: r ? { electorate: r.electorate, issued: r.issued } : null,
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** 공고된 게시판의 끝: 기록 수와 마지막 체인 해시 */
export type BoardHeadExpectation = { entries: number; head: string };

/**
 * [개표 위원의 기기] 게시판을 검증하며 합친 암호문에 대한 자기 몫을 계산한다.
 * expected 를 주면 받은 게시판이 공고된 것과 다를 때 계산하지 않는다. 문턱 방식에서는 꼭 넘긴다:
 * 투표함이 일부만 담은 게시판을 주고 복호화를 받아 가는 일을 막는다 (gpyo-crypto PROTOCOL.md 10.2절).
 * x 는 전원 방식에서는 비밀키, 문턱 방식에서는 키 절차에 쓴 비밀이다.
 */
export function decryptShare(
  board: BoardJson,
  index: number,
  x: string,
  expected?: BoardHeadExpectation,
): ShareJson[][] {
  return trusteeDecrypt(board, index, x, expected);
}

export type BoardJob =
  | { kind: 'verify'; board: BoardJson; expect: BoardExpectation }
  | {
      kind: 'decrypt';
      board: BoardJson;
      index: number;
      x: string;
      expected?: BoardHeadExpectation;
    };
export type BoardJobResult =
  | { kind: 'verify'; report: BoardReport }
  | { kind: 'decrypt'; shares: ShareJson[][] }
  | { kind: 'error'; reason: string };

export function runBoardJob(job: BoardJob): BoardJobResult {
  try {
    return job.kind === 'verify'
      ? { kind: 'verify', report: checkBoard(job.board, job.expect) }
      : { kind: 'decrypt', shares: decryptShare(job.board, job.index, job.x, job.expected) };
  } catch (e) {
    return { kind: 'error', reason: e instanceof Error ? e.message : String(e) };
  }
}
