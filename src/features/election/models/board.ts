import {
  boardHead,
  countedBallots,
  electionPublicKey,
  trusteeDecrypt,
  verifyBoard,
} from 'gpyo-crypto';

import { type BoardJson, type ElectionJson, type ElectionResult, type ShareJson } from './types';

export type BoardExpectation = {
  electionId: string;
  /** 내가 아는 선거 정의(투표할 때 쓴 것). 주면 게시판의 선거 정의 전체가 이것과 같아야 한다. */
  election?: ElectionJson;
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
    // id 만 같고 발급 키·위원 키·문항이 다른 게시판을 같은 선거로 받아들이지 않는다
    const diff = expect.election ? electionMismatch(expect.election, board.election) : null;
    if (diff) throw new Error(`게시판의 선거 정보가 내가 아는 선거와 달라요: ${diff}.`);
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
          `표 수가 맞지 않아요. 표 ${counted}, 발급 ${r.issued}, 선거인 ${r.electorate}`,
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

/**
 * 값을 견주기 위한 정본 표기: 키를 정렬하고 공백을 없앤 JSON.
 * gpyo-api 의 canonicalJson (src/common/canonical.ts) 과 같은 글자를 낸다.
 */
export function canonicalJson(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/**
 * 받은 선거 정의가 내가 아는 선거 정의와 다른 곳을 말로 알려 준다. 같으면 null.
 * 선거 id 만 같고 발급 키·위원 키·문항이 다른 게시판을 같은 선거로 받아들이지 않기 위한 것이다.
 */
export function electionMismatch(
  known: ElectionJson,
  got: ElectionJson | undefined,
): string | null {
  if (!got || typeof got !== 'object') return '선거 정보가 없어요';
  if (got.id !== known.id) return '다른 선거예요';
  const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);
  if (!same(got.issuerKey, known.issuerKey)) return '투표권 발급 키가 달라요';
  if (!same(got.trustees, known.trustees) || !same(got.keygen, known.keygen))
    return '개표 위원의 키가 달라요';
  if (!same(got.contests, known.contests)) return '문항이나 선택지가 달라요';
  if (got.allowRevote !== known.allowRevote) return '다시 투표 허용 여부가 달라요';
  if (!same(got, known)) return '선거 정보가 달라요';
  return null;
}

/** 공고된 게시판의 끝: 기록 수와 마지막 체인 해시 */
export type BoardHeadExpectation = { entries: number; head: string };

const isHead = (v: unknown): v is BoardHeadExpectation =>
  !!v &&
  typeof v === 'object' &&
  Number.isInteger((v as BoardHeadExpectation).entries) &&
  (v as BoardHeadExpectation).entries >= 0 &&
  typeof (v as BoardHeadExpectation).head === 'string' &&
  /^[0-9a-f]{64}$/.test((v as BoardHeadExpectation).head);

/** 위원이 복호화하기 전에 눈으로 견줘 볼 값들 */
export type BoardInspection = {
  /** 내려받은 게시판의 기록 수 */
  entries: number;
  /** 집계에 들어갈 표 수(투표권마다 마지막 표) */
  counted: number;
  /** 내려받은 게시판의 끝 값(마지막 체인 해시, 16진 64자) */
  head: string;
  /** 게시판의 선거 정보에서 다시 계산한 선거 공개키 (16진 64자) */
  electionKey: string;
};

/**
 * [개표 위원의 기기] 1단계: 비밀키를 쓰기 전에 내려받은 게시판을 검증한다.
 * 선거 정보가 내가 아는 것(known)과 같은지 보고, 체인·투표권 서명·표의 증명을 모두 확인한 다음
 * 위원이 공고와 견줄 값(기록 수, 끝 값, 선거 공개키)을 돌려준다. 키 방식과 상관없이 같다.
 */
export function inspectBoard(board: BoardJson, known: ElectionJson): BoardInspection {
  const diff = electionMismatch(known, board?.election);
  if (diff) throw new Error(`게시판이 내가 아는 선거와 달라요: ${diff}. 복호화하지 않았어요.`);
  const counted = countedBallots(board).length;
  const { entries, head } = boardHead(board);
  return { entries, counted, head, electionKey: electionPublicKey(board.election) };
}

/**
 * [개표 위원의 기기] 2단계: 게시판을 검증하며 합친 암호문에 대한 자기 몫을 계산한다.
 * expected(공고된 기록 수와 끝 값)와 known(내가 아는 선거 정의)은 전원 방식에서도 꼭 넘긴다.
 * 없거나, 받은 게시판이 그것과 다르면 계산하지 않는다: 투표함이 일부만 담은 게시판이나 다른 키로 만든
 * 게시판을 주고 복호화를 받아 가는 일을 막는다 (gpyo-crypto PROTOCOL.md 10.2절).
 * x 는 전원 방식에서는 비밀키, 문턱 방식에서는 키 절차에 쓴 비밀이다.
 */
export function decryptShare(
  board: BoardJson,
  index: number,
  x: string,
  expected: BoardHeadExpectation,
  known: ElectionJson,
): ShareJson[][] {
  if (!isHead(expected))
    throw new Error('마감 공고(게시판 기록 수와 끝 값) 없이는 복호화하지 않아요.');
  if (!known) throw new Error('확정된 선거 정보 없이는 복호화하지 않아요.');
  const diff = electionMismatch(known, board?.election);
  if (diff) throw new Error(`게시판이 내가 아는 선거와 달라요: ${diff}. 복호화하지 않았어요.`);
  return trusteeDecrypt(board, index, x, { entries: expected.entries, head: expected.head });
}

/** 내가 낸 표를 가리키는 값. 검증 코드만 알아도 되고, 제출할 때 받아 둔 revision 과 체인 값이 있으면 함께 견준다. */
export type MyBallot = { receipt: string; revision?: number; chainHash?: string };

/**
 * 검증한 게시판에서 직접 읽은 내 표의 상태.
 *   COUNTED: 내 투표권의 마지막 기록이 내 표다. 집계에 들어간다.
 *   SUPERSEDED: 내 표는 게시판에 있지만 같은 투표권으로 나중에 낸 표가 있다. 집계에는 그 표가 들어간다.
 *   MISSING: 게시판에 내 검증 코드의 표가 없다.
 */
export type MyBallotStatus = (
  | {
      status: 'COUNTED' | 'SUPERSEDED';
      /** 게시판에서 내 표의 자리(0부터)와 revision */
      index: number;
      revision: number;
      /** 제출할 때 받아 둔 revision·체인 값과 같은지. 받아 둔 값이 없으면 null */
      chainMatches: boolean | null;
      /** 같은 투표권의 마지막 기록 */
      latest: { index: number; revision: number; receipt: string };
    }
  | { status: 'MISSING' }
) & {
  /** 게시판 기록 수와 끝 값 */
  entries: number;
  head: string;
  /** 게시판에 개표 기록이 있고 그 검증까지 통과했는지 */
  tallied: boolean;
  /** 마감 공고(기록 수와 끝 값)와 같은지. 공고를 넘기지 않았으면 null */
  closingMatches: boolean | null;
};

/**
 * "내 표가 집계에 들어가는가"를 투표함의 대답이 아니라 게시판에서 직접 확인한다.
 * 게시판의 선거 정의가 내가 아는 것과 같은지 보고, 체인·투표권 서명·표의 증명(개표 뒤에는 복호화 증명과 득표까지)을
 * 모두 검증한 다음, 내 검증 코드의 기록과 그 투표권의 마지막 기록을 찾는다.
 */
export function findMyBallot(
  board: BoardJson,
  known: ElectionJson,
  mine: MyBallot,
  closing?: BoardHeadExpectation | null,
): MyBallotStatus {
  const diff = electionMismatch(known, board?.election);
  if (diff) throw new Error(`게시판이 내가 아는 선거와 달라요: ${diff}.`);
  if (board.tally) verifyBoard(board);
  else countedBallots(board);
  const { entries, head } = boardHead(board);
  const common = {
    entries,
    head,
    tallied: !!board.tally,
    closingMatches: closing ? closing.entries === entries && closing.head === head : null,
  };
  const index = board.entries.findIndex((e) => e.receipt === mine.receipt);
  if (index < 0) return { status: 'MISSING', ...common };
  const entry = board.entries[index];
  let last = index;
  board.entries.forEach((e, i) => {
    if (i > last && e.token === entry.token) last = i;
  });
  const latest = board.entries[last];
  return {
    status: latest.receipt === mine.receipt ? 'COUNTED' : 'SUPERSEDED',
    index,
    revision: entry.revision,
    chainMatches:
      mine.chainHash === undefined
        ? null
        : entry.chainHash === mine.chainHash &&
          (mine.revision === undefined || entry.revision === mine.revision),
    latest: { index: last, revision: latest.revision, receipt: latest.receipt },
    ...common,
  };
}

export type BoardJob =
  | { kind: 'verify'; board: BoardJson; expect: BoardExpectation }
  | {
      kind: 'ballot';
      board: BoardJson;
      election: ElectionJson;
      mine: MyBallot;
      closing?: BoardHeadExpectation | null;
    }
  | { kind: 'inspect'; board: BoardJson; election: ElectionJson }
  | {
      kind: 'decrypt';
      board: BoardJson;
      index: number;
      x: string;
      expected: BoardHeadExpectation;
      election: ElectionJson;
    };
export type BoardJobResult =
  | { kind: 'verify'; report: BoardReport }
  | { kind: 'ballot'; status: MyBallotStatus }
  | { kind: 'inspect'; inspection: BoardInspection }
  | { kind: 'decrypt'; shares: ShareJson[][] }
  | { kind: 'error'; reason: string };

export function runBoardJob(job: BoardJob): BoardJobResult {
  try {
    if (job.kind === 'verify') return { kind: 'verify', report: checkBoard(job.board, job.expect) };
    if (job.kind === 'ballot')
      return {
        kind: 'ballot',
        status: findMyBallot(job.board, job.election, job.mine, job.closing),
      };
    if (job.kind === 'inspect')
      return { kind: 'inspect', inspection: inspectBoard(job.board, job.election) };
    return {
      kind: 'decrypt',
      shares: decryptShare(job.board, job.index, job.x, job.expected, job.election),
    };
  } catch (e) {
    return { kind: 'error', reason: e instanceof Error ? e.message : String(e) };
  }
}
