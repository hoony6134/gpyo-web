import {
  type EntryJson,
  boardHead,
  chainNext,
  genesisOf,
  issuerKey,
  newToken,
  receiptOf,
  token as blindToken,
  tokenMessage,
  trusteeKeygen,
} from 'gpyo-crypto';
import { beforeAll, describe, expect, it } from 'vitest';

import { bytesToHex } from '@/common/utils';

import {
  canonicalJson,
  decryptShare,
  electionMismatch,
  findMyBallot,
  inspectBoard,
  runBoardJob,
} from './board';
import { type BoardJson, type ElectionJson } from './types';
import { prepareBallot } from './vote';

let issuer: blindToken.IssuerSecret;
let election: ElectionJson;
let secrets: string[];
let board: BoardJson;

/** 발급 키로 서명한 투표권 */
function issue(e: ElectionJson) {
  const token = newToken();
  const pk = issuerKey(e);
  const msg = tokenMessage(e.id, token);
  const { blinded, inv } = blindToken.blind(pk, msg);
  const signature = bytesToHex(
    blindToken.finalize(pk, msg, blindToken.blindSign(issuer, blinded), inv),
  );
  return { token, signature };
}

/** 표 한 장을 만들어 게시판 끝에 붙인다. 투표권을 주면 그 투표권으로 다시 낸다. */
function cast(to: BoardJson, pick: number, voter = issue(to.election)): EntryJson {
  const { ballot } = prepareBallot(to.election, voter, [pick]);
  const receipt = receiptOf(ballot);
  const prev = to.entries.at(-1)?.chainHash ?? genesisOf(to.election);
  const revision = to.entries.filter((e) => e.token === voter.token).length;
  const entry = {
    ...voter,
    ballot,
    revision,
    receipt,
    chainHash: chainNext(prev, voter.token, revision, receipt),
  };
  to.entries.push(entry);
  return entry;
}

/** 투표함이 표 하나만 남기고 체인을 다시 계산한 게시판 */
function only(entry: EntryJson): BoardJson {
  const chainHash = chainNext(genesisOf(election), entry.token, 0, entry.receipt);
  return { ...board, entries: [{ ...entry, chainHash }], tally: null };
}

beforeAll(async () => {
  issuer = await blindToken.generateIssuerKey(2048);
  const id = 'e-board-1';
  const trustees = [0, 1, 2].map((i) => trusteeKeygen(id, i));
  secrets = trustees.map((t) => t.x);
  election = {
    id,
    title: '제16대 G하우스장 선거',
    contests: [{ title: '하우스장', options: ['김하늘', '박바다', '기권'] }],
    issuerKey: { n: issuer.n.toString(16), e: issuer.e.toString(16) },
    trustees: trustees.map((t) => t.pub),
    allowRevote: false,
  };
  board = { format: 'gpyo-board/v1', election, entries: [], tally: null };
  for (const pick of [0, 1, 0, 2, 1]) cast(board, pick);
});

describe('선거 정의 견주기', () => {
  it('키 순서가 달라도 같은 정의는 같다고 본다', () => {
    const shuffled = Object.fromEntries(Object.entries(election).reverse()) as ElectionJson;
    expect(canonicalJson(shuffled)).toBe(canonicalJson(election));
    expect(electionMismatch(election, shuffled)).toBeNull();
  });

  it('id 만 같고 발급 키, 위원 키, 문항, 다시 투표 허용이 다르면 다르다고 한다', () => {
    const other = trusteeKeygen(election.id, 0).pub;
    expect(
      electionMismatch(election, { ...election, issuerKey: { ...election.issuerKey, e: '3' } }),
    ).toContain('발급 키');
    expect(
      electionMismatch(election, {
        ...election,
        trustees: [other, ...election.trustees!.slice(1)],
      }),
    ).toContain('위원');
    expect(
      electionMismatch(election, {
        ...election,
        contests: [{ title: '하우스장', options: ['박바다', '김하늘', '기권'] }],
      }),
    ).toContain('문항');
    expect(electionMismatch(election, { ...election, allowRevote: true })).toContain('다시 투표');
    expect(electionMismatch(election, { ...election, id: 'e-other' })).not.toBeNull();
    expect(electionMismatch(election, undefined)).not.toBeNull();
  });
});

describe('개표 위원의 게시판 확인 (전원 방식)', () => {
  it('검증한 게시판의 기록 수, 집계될 표 수, 끝 값, 선거 공개키를 돌려준다', () => {
    const seen = inspectBoard(board, election);
    expect(seen).toMatchObject({ entries: 5, counted: 5, head: board.entries[4].chainHash });
    expect(seen.electionKey).toMatch(/^[0-9a-f]{64}$/);
  });

  it('내가 아는 선거와 다른 선거 정의를 실은 게시판은 받아들이지 않는다', () => {
    const forged = { ...board, election: { ...election, allowRevote: true } };
    expect(() => inspectBoard(forged, election)).toThrow('내가 아는 선거와 달라요');
    expect(() => decryptShare(forged, 0, secrets[0], boardHead(forged), election)).toThrow(
      '내가 아는 선거와 달라요',
    );
  });

  it('마감 공고 없이는 전원 방식에서도 복호화하지 않는다', () => {
    const job = { kind: 'decrypt', board, index: 0, x: secrets[0] } as unknown as Parameters<
      typeof runBoardJob
    >[0];
    expect(runBoardJob(job)).toEqual({
      kind: 'error',
      reason: '마감 공고(게시판 기록 수와 끝 값) 없이는 복호화하지 않아요.',
    });
    expect(() =>
      decryptShare(board, 0, secrets[0], { entries: 5, head: 'abcd' }, election),
    ).toThrow('마감 공고');
  });

  it('투표함이 표 한 장만 남긴 게시판을 주면 공고와 달라서 복호화하지 않는다', () => {
    const closing = boardHead(board);
    const single = only(board.entries[3]);
    // 줄인 게시판은 그 자체로는 검증을 통과한다. 막는 것은 공고와의 비교뿐이다.
    expect(inspectBoard(single, election)).toMatchObject({ entries: 1, counted: 1 });
    for (const [i, x] of secrets.entries()) {
      const out = runBoardJob({
        kind: 'decrypt',
        board: single,
        index: i,
        x,
        expected: closing,
        election,
      });
      expect(out.kind).toBe('error');
    }
    // 공고와 같은 게시판이면 계산한다
    const ok = runBoardJob({
      kind: 'decrypt',
      board,
      index: 0,
      x: secrets[0],
      expected: closing,
      election,
    });
    expect(ok.kind).toBe('decrypt');
  });
});

describe('내 표가 집계에 들어가는지 게시판에서 직접 확인하기', () => {
  it('내 투표권의 마지막 기록이 내 표면 COUNTED, 받아 둔 체인 값과도 견준다', () => {
    const mine = board.entries[2];
    expect(findMyBallot(board, election, mine, boardHead(board))).toMatchObject({
      status: 'COUNTED',
      index: 2,
      revision: 0,
      chainMatches: true,
      closingMatches: true,
      entries: 5,
      tallied: false,
    });
    // 검증 코드만 아는 경우
    expect(findMyBallot(board, election, { receipt: mine.receipt })).toMatchObject({
      status: 'COUNTED',
      chainMatches: null,
      closingMatches: null,
    });
  });

  it('투표함이 내 표를 넣지 않았으면 조회에 뭐라고 답하든 MISSING', () => {
    const mine = board.entries[3];
    const dropped: BoardJson = { ...board, entries: [] };
    for (const e of board.entries.filter((e) => e !== mine)) {
      const prev = dropped.entries.at(-1)?.chainHash ?? genesisOf(election);
      dropped.entries.push({ ...e, chainHash: chainNext(prev, e.token, 0, e.receipt) });
    }
    // 표를 뺀 게시판도 그 자체로는 검증을 통과한다
    expect(inspectBoard(dropped, election)).toMatchObject({ entries: 4 });
    expect(findMyBallot(dropped, election, mine)).toMatchObject({ status: 'MISSING', entries: 4 });
    // 마감 공고와 견주면 게시판이 줄어든 것도 드러난다
    expect(findMyBallot(dropped, election, mine, boardHead(board)).closingMatches).toBe(false);
  });

  it('내 표 앞의 기록이 바뀌어 체인 값이 달라지면 알려 준다', () => {
    const mine = board.entries[4];
    const rewritten: BoardJson = { ...board, entries: [] };
    for (const e of board.entries.slice(1)) {
      const prev = rewritten.entries.at(-1)?.chainHash ?? genesisOf(election);
      rewritten.entries.push({ ...e, chainHash: chainNext(prev, e.token, 0, e.receipt) });
    }
    expect(findMyBallot(rewritten, election, mine)).toMatchObject({
      status: 'COUNTED',
      chainMatches: false,
    });
  });

  it('같은 투표권으로 나중에 낸 표가 있으면 SUPERSEDED', () => {
    const revote = { ...election, allowRevote: true };
    const b: BoardJson = { format: 'gpyo-board/v1', election: revote, entries: [], tally: null };
    const voter = issue(revote);
    const first = cast(b, 0, voter);
    cast(b, 2);
    const second = cast(b, 1, voter);
    expect(findMyBallot(b, revote, first)).toMatchObject({
      status: 'SUPERSEDED',
      index: 0,
      latest: { index: 2, revision: 1, receipt: second.receipt },
    });
    expect(findMyBallot(b, revote, second)).toMatchObject({ status: 'COUNTED', revision: 1 });
    expect(runBoardJob({ kind: 'ballot', board: b, election: revote, mine: first })).toMatchObject({
      kind: 'ballot',
      status: { status: 'SUPERSEDED' },
    });
  });

  it('검증을 통과하지 못하는 게시판이나 다른 선거의 게시판에서는 찾지 않는다', () => {
    const mine = board.entries[0];
    const broken = { ...board, entries: board.entries.slice(1) };
    expect(() => findMyBallot(broken, election, mine)).toThrow();
    expect(() => findMyBallot(board, { ...election, allowRevote: true }, mine)).toThrow(
      '내가 아는 선거와 달라요',
    );
  });
});
