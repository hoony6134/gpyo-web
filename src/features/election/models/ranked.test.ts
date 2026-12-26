import {
  assembleTally,
  boardHead,
  chainNext,
  checkBallot,
  electionKey,
  genesis,
  issuerKey,
  newToken,
  rankedTuples,
  receiptOf,
  token as blindToken,
  tokenMessage,
  trusteeKeygen,
} from 'gpyo-crypto';
import { beforeAll, describe, expect, it } from 'vitest';

import { type FetchLike } from '@/common/lib';
import { bytesToHex } from '@/common/utils';

import { checkBoard, decryptShare } from './board';
import { createBoxClient } from './box-client';
import { type Choice, cellRanking, isRankedContest, rankedReport } from './ranked';
import { type BoardJson, type ElectionJson, type VotingToken } from './types';
import { auditPreparedBallot, prepareBallot } from './vote';

const contest = {
  title: '회장단',
  options: ['김하늘', '박바다', '이산들', '최구름'],
  type: 'ranked' as const,
  depth: 2,
  allowBlank: true,
  denominator: 'continuing' as const,
  tieBreak: 'stop' as const,
};
const tuples = rankedTuples(4, 2, true);
const countsOf = (ballots: number[][]) => {
  const counts = tuples.map(() => 0);
  for (const b of ballots) counts[tuples.findIndex((t) => t.join() === b.join())]++;
  return counts;
};
// 1순위: 김하늘 4, 박바다 3, 이산들 3, 최구름 1, 기권 1
const ballots = [
  [0, 1],
  [0, 2],
  [0],
  [0, 3],
  [1, 0],
  [1, 2],
  [1],
  [2, 1],
  [2, 1],
  [2, 3],
  [3, 1],
  [],
];

describe('순위 선택 문항의 모양', () => {
  it('선거 정의의 type 으로 구분한다', () => {
    expect(isRankedContest(contest)).toBe(true);
    expect(isRankedContest({ options: ['찬성', '반대'] })).toBe(false);
    expect(isRankedContest({ options: ['찬성', '반대'], type: 'choice' })).toBe(false);
    expect(isRankedContest(undefined)).toBe(false);
  });

  it('칸 번호를 순위로 바꾼다: 기권, 1순위만, 1순위와 2순위 순서', () => {
    expect(cellRanking(contest, 0)).toEqual([]);
    expect(cellRanking(contest, 1)).toEqual([0]);
    expect(cellRanking(contest, 5)).toEqual([0, 1]);
    expect(cellRanking(contest, 16)).toEqual([3, 2]);
    expect(cellRanking({ ...contest, allowBlank: false }, 0)).toEqual([0]);
    expect(cellRanking({ options: ['찬성', '반대'] }, 1)).toEqual([1]);
  });
});

describe('순위 선택 결과 다시 계산하기', () => {
  it('단계마다 득표, 탈락한 후보, 옮겨 간 표, 더 세지 않는 표를 낸다', () => {
    const report = rankedReport(contest, countsOf(ballots))!;
    expect(report).toMatchObject({
      status: 'elected',
      winner: { option: 1, label: '박바다' },
      total: 12,
      blank: 1,
      valid: 11,
      order: null,
    });
    expect(report.rounds).toHaveLength(3);
    const [r1, r2, r3] = report.rounds;
    expect(r1.rows.map((r) => [r.label, r.votes, r.gained])).toEqual([
      ['김하늘', 4, 0],
      ['박바다', 3, 0],
      ['이산들', 3, 0],
      ['최구름', 1, 0],
    ]);
    expect(r1).toMatchObject({ denominator: 11, needed: 6, exhausted: 0 });
    // 최구름 탈락: 그 표 한 장은 2순위인 박바다에게
    expect(r1.eliminated).toEqual({
      option: 3,
      label: '최구름',
      votes: 1,
      tie: null,
      transfers: [{ option: 1, label: '박바다', votes: 1 }],
      exhausted: 0,
    });
    expect(r2.rows.map((r) => [r.label, r.votes, r.gained])).toEqual([
      ['김하늘', 4, 0],
      ['박바다', 4, 1],
      ['이산들', 3, 0],
    ]);
    // 이산들 탈락: 두 장은 박바다에게, 한 장(2순위가 이미 탈락한 최구름)은 더 세지 않는다
    expect(r2.eliminated).toMatchObject({
      label: '이산들',
      transfers: [{ option: 1, label: '박바다', votes: 2 }],
      exhausted: 1,
    });
    expect(r3).toMatchObject({ denominator: 10, needed: 6, exhausted: 1, newlyExhausted: 1 });
    expect(r3.rows.map((r) => [r.label, r.votes, r.gained])).toEqual([
      ['김하늘', 4, 0],
      ['박바다', 6, 2],
    ]);
    expect(r3.rows[1].share).toBe(60);
    expect(r3.eliminated).toBeNull();
  });

  it('공개된 원자료(조합별 표 수)를 이름과 함께 준다', () => {
    const report = rankedReport(contest, countsOf(ballots))!;
    expect(report.tuples).toHaveLength(17);
    expect(report.tuples[0]).toEqual({ ranking: [], labels: [], count: 1 });
    expect(report.tuples.find((t) => t.ranking.join() === '2,1')).toEqual({
      ranking: [2, 1],
      labels: ['이산들', '박바다'],
      count: 2,
    });
    expect(report.tuples.reduce((sum, t) => sum + t.count, 0)).toBe(12);
  });

  it('최저 득표가 같으면 동률로 남기고, 선거관리 기구가 정한 순서를 받으면 이어서 계산한다', () => {
    const three = { ...contest, options: ['김하늘', '박바다', '이산들'], allowBlank: false };
    const t3 = rankedTuples(3, 2, false);
    const counts = t3.map(() => 0);
    for (const b of [
      [0, 1],
      [0, 2],
      [1, 0],
      [2, 1],
    ])
      counts[t3.findIndex((t) => t.join() === b.join())]++;

    const tie = rankedReport(three, counts)!;
    expect(tie.status).toBe('tie');
    expect(tie.winner).toBeNull();
    expect(tie.tied.map((t) => t.label)).toEqual(['박바다', '이산들']);
    expect(tie.rounds).toHaveLength(1);

    // 박바다를 탈락시키기로 했다: 그 표는 2순위인 김하늘에게 가서 김하늘이 4표 중 3표
    const decided = rankedReport(three, counts, [1])!;
    expect(decided).toMatchObject({ status: 'elected', winner: { label: '김하늘' }, order: [1] });
    expect(decided.rounds[0].eliminated).toMatchObject({ label: '박바다', tie: 'order' });

    // 서버가 엉뚱한 순서를 줘도 계산이 깨지지 않는다
    expect(rankedReport(three, counts, [9])!.status).toBe('tie');
    expect(rankedReport(three, counts, 'x')!.status).toBe('tie');
    expect(rankedReport(three, counts, [])!.order).toBeNull();
  });

  it('앞 단계 득표로 동률을 푸는 규칙이면 그 사실을 적는다', () => {
    const lookback = { ...contest, allowBlank: false, tieBreak: 'lookback' as const };
    const t4 = rankedTuples(4, 2, false);
    const counts = t4.map(() => 0);
    // 1단계: 4, 3, 2, 1 → 최구름 탈락, 그 표가 이산들에게 → 2단계: 4, 3, 3 → 박바다와 이산들이 동률, 앞 단계에서 적었던 이산들 탈락
    for (const b of [[0], [0], [0], [0], [1], [1], [1], [2], [2], [3, 2]])
      counts[t4.findIndex((t) => t.join() === b.join())]++;
    const report = rankedReport(lookback, counts)!;
    expect(report.rounds[1].eliminated).toMatchObject({ label: '이산들', tie: 'lookback' });
    expect(report.tieBreak).toBe('lookback');
  });

  it('표 수가 문항과 맞지 않으면 계산하지 않는다', () => {
    expect(rankedReport(contest, [1, 2, 3])).toBeNull();
    expect(rankedReport({ options: ['찬성', '반대'] }, [1, 2])).toBeNull();
    expect(
      rankedReport(
        contest,
        tuples.map(() => -1),
      ),
    ).toBeNull();
  });
});

describe('순위 선택 표를 만들고, 열어 보고, 게시판에서 다시 세기', () => {
  let election: ElectionJson;
  let secrets: string[];
  let issuer: blindToken.IssuerSecret;
  const voter = (): VotingToken => {
    const token = newToken();
    const pk = issuerKey(election);
    const msg = tokenMessage(election.id, token);
    const { blinded, inv } = blindToken.blind(pk, msg);
    const signature = blindToken.finalize(pk, msg, blindToken.blindSign(issuer, blinded), inv);
    return { token, signature: bytesToHex(signature) };
  };

  beforeAll(async () => {
    issuer = await blindToken.generateIssuerKey(2048);
    const id = 'e-ranked-1';
    const trustees = [0, 1].map((i) => trusteeKeygen(id, i));
    secrets = trustees.map((t) => t.x);
    election = {
      id,
      title: '제40대 총학생회장단 선거',
      contests: [contest, { title: '회칙 개정', options: ['찬성', '반대'] }],
      issuerKey: { n: issuer.n.toString(16), e: issuer.e.toString(16) },
      trustees: trustees.map((t) => t.pub),
      allowRevote: false,
    };
  });

  it('열어 본 표는 고른 순위와 맞고, 순서를 바꾼 순위나 1순위만 적은 것과는 맞지 않는다', () => {
    const token = voter();
    const prepared = prepareBallot(election, token, [[2, 0], 1]);
    expect(prepared.choices).toEqual([[2, 0], 1]);
    const audit = auditPreparedBallot(election, prepared);
    expect(audit.ok).toBe(true);
    expect(audit.record.choices).toEqual([[2, 0], 1]);
    for (const other of [
      [[0, 2], 1],
      [[2], 1],
      [[], 1],
      [[2, 0], 0],
    ] as Choice[][])
      expect(auditPreparedBallot(election, { ...prepared, choices: other }).ok).toBe(false);
    // 1순위만 적은 표, 기권 표도 같은 방법으로 열어 볼 수 있다
    for (const choices of [
      [[3], 0],
      [[], 0],
    ] as Choice[][])
      expect(auditPreparedBallot(election, prepareBallot(election, token, choices)).ok).toBe(true);
  });

  it('같은 후보를 두 번 적거나 기권을 받지 않는 문항에 빈 순위를 내면 표가 만들어지지 않는다', () => {
    const token = voter();
    expect(() => prepareBallot(election, token, [[1, 1], 0])).toThrow();
    expect(() => prepareBallot(election, token, [[0, 1, 2], 0])).toThrow();
    expect(() => prepareBallot(election, token, [1, 0])).toThrow();
    const strict = { ...election, contests: [{ ...contest, allowBlank: false }] };
    expect(() => prepareBallot(strict, token, [[]])).toThrow();
  });

  it('게시판을 복호화하면 브라우저 검증이 조합별 표 수를 다시 계산해 내고, 거기서 당선자가 나온다', () => {
    const board: BoardJson = { format: 'gpyo-board/v1', election, entries: [], tally: null };
    for (const [i, ranking] of ballots.entries()) {
      const token = voter();
      const { ballot } = prepareBallot(election, token, [ranking, i % 2]);
      checkBallot(election, electionKey(election).h, token.token, ballot);
      const receipt = receiptOf(ballot);
      const prev = board.entries.at(-1)?.chainHash ?? genesis(election.id);
      board.entries.push({
        ...token,
        ballot,
        revision: 0,
        receipt,
        chainHash: chainNext(prev, token.token, 0, receipt),
      });
    }
    expect(checkBoard(board, { electionId: election.id })).toMatchObject({
      ok: true,
      counts: null,
    });
    board.tally = assembleTally(
      board,
      secrets.map((x, i) => decryptShare(board, i, x, boardHead(board), election)),
    );
    const expected = [countsOf(ballots), [6, 6]];
    const report = checkBoard(board, {
      electionId: election.id,
      result: {
        counts: expected,
        electorate: 40,
        issued: 12,
        ballots: 12,
        boardHeadHash: board.entries.at(-1)!.chainHash,
      },
    });
    expect(report).toMatchObject({ ok: true, counts: expected, entries: 12, counted: 12 });
    if (!report.ok || !report.counts) throw new Error('검증 실패');
    expect(rankedReport(election.contests[0], report.counts[0])!.winner?.label).toBe('박바다');
  }, 60_000);
});

describe('게시판을 쪽으로 나눠 받기', () => {
  const BOX = 'https://box.gpyo.test/v1';
  const entry = (n: number) => ({ token: `t${n}` }) as unknown as BoardJson['entries'][number];
  const pages = (
    parts: { entries: number[]; next: number | null | undefined; tally?: unknown }[],
  ) => {
    const urls: string[] = [];
    const fetch: FetchLike = async (url) => {
      urls.push(url);
      const from = Number(new URL(url).searchParams.get('from'));
      const part = parts.find((p) => (p.entries[0] ?? 0) === from) ?? parts[0];
      return new Response(
        JSON.stringify({
          format: 'gpyo-board/v1',
          election: { id: 'e1' },
          entries: part.entries.map(entry),
          tally: part.tally ?? null,
          ...(part.next === undefined ? {} : { page: { from, next: part.next } }),
        }),
        { status: 200 },
      );
    };
    return { urls, box: createBoxClient(fetch) };
  };

  it('다음 쪽이 없을 때까지 차례로 받아 이어 붙인다', async () => {
    const { urls, box } = pages([
      { entries: [0, 1], next: 2 },
      { entries: [2, 3], next: 4 },
      { entries: [4], next: null, tally: { counts: [[5]] } },
    ]);
    const board = await box.board(BOX, 'e1');
    expect(board.entries.map((e) => e.token)).toEqual(['t0', 't1', 't2', 't3', 't4']);
    expect(board.tally).toEqual({ counts: [[5]] });
    expect(Object.keys(board).sort()).toEqual(['election', 'entries', 'format', 'tally']);
    expect(urls).toEqual([0, 2, 4].map((n) => `${BOX}/elections/e1/board?from=${n}`));
  });

  it('쪽을 나누지 않는 옛 투표함의 응답도 그대로 받는다', async () => {
    const { urls, box } = pages([{ entries: [0, 1, 2], next: undefined }]);
    expect((await box.board(BOX, 'e1')).entries).toHaveLength(3);
    expect(urls).toHaveLength(1);
  });

  it('쪽이 이어지지 않으면 받지 않는다', async () => {
    await expect(pages([{ entries: [0, 1], next: 5 }]).box.board(BOX, 'e1')).rejects.toThrow();
    await expect(pages([{ entries: [], next: 0 }]).box.board(BOX, 'e1')).rejects.toThrow();
  });
});
