import { rankedTuples } from 'gpyo-crypto';
import { describe, expect, it } from 'vitest';

import { josa } from '@/common/utils';
import { type ElectionJson } from '@/features/election/models';

import { methodLabel, rankedOrderOf } from './election-view';
import {
  choiceLabel,
  countsSummary,
  denominatorLabel,
  rankedHeadline,
  rankedReport,
  rankingLabel,
  roundSentences,
} from './ranked-view';

const contest = {
  title: '회장단',
  options: ['김하늘', '박바다', '이산들', '최구름'],
  type: 'ranked' as const,
  depth: 2,
  allowBlank: true,
  denominator: 'continuing' as const,
  tieBreak: 'stop' as const,
};
const counts = (c: { options: string[]; allowBlank: boolean }, ballots: number[][]) => {
  const tuples = rankedTuples(c.options.length, 2, c.allowBlank);
  const out = tuples.map(() => 0);
  for (const b of ballots) out[tuples.findIndex((t) => t.join() === b.join())]++;
  return out;
};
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

describe('조사', () => {
  it('받침이 있으면 앞의 것, 없으면 뒤의 것을 붙인다', () => {
    expect(josa('김하늘', '이', '가')).toBe('김하늘이');
    expect(josa('박바다', '이', '가')).toBe('박바다가');
    expect(josa('기호 1', '이', '가')).toBe('기호 1이(가)');
    expect(josa('Kim', '이', '가')).toBe('Kim이(가)');
  });
});

describe('순위를 적는 말', () => {
  it('순위마다 이름을 붙이고, 빈 순위는 기권이다', () => {
    expect(rankingLabel(['김하늘', '박바다'])).toBe('1순위 김하늘, 2순위 박바다');
    expect(rankingLabel(['김하늘'])).toBe('1순위 김하늘');
    expect(rankingLabel([])).toBe('기권');
    expect(choiceLabel(contest.options, [2, 0])).toBe('1순위 이산들, 2순위 김하늘');
    expect(choiceLabel(contest.options, [])).toBe('기권');
    expect(choiceLabel(['찬성', '반대'], 1)).toBe('반대');
  });
});

describe('단계별 설명', () => {
  it('당선까지의 과정을 차례대로 문장으로 적는다', () => {
    const report = rankedReport(contest, counts(contest, ballots))!;
    expect(rankedHeadline(report)).toBe('박바다 당선');
    expect(denominatorLabel(report)).toBe('그 단계에 남아 있는 표');
    expect(report.rounds.map((r) => roundSentences(report, r))).toEqual([
      [
        '모든 표를 1순위 후보에게 한 표씩 셌어요.',
        '과반인 6표 이상을 얻은 후보가 없어서, 표가 가장 적은 최구름이 탈락했어요.',
        '최구름의 표 가운데 1표는 다음 순위로 적힌 박바다에게 옮겨 갔어요.',
      ],
      [
        '과반인 6표 이상을 얻은 후보가 없어서, 표가 가장 적은 이산들이 탈락했어요.',
        '이산들의 표 가운데 2표는 다음 순위로 적힌 박바다에게 옮겨 갔어요.',
        '1표는 다음 순위가 비어 있거나 이미 탈락한 후보여서, 다음 단계부터 세지 않아요.',
      ],
      ['박바다가 10표 가운데 6표를 얻어 과반인 6표 이상을 채웠어요.'],
    ]);
  });

  it('1순위만으로 과반이면 한 단계로 끝난다', () => {
    const report = rankedReport(contest, counts(contest, [[0], [0, 1], [0, 2], [1]]))!;
    expect(report.rounds).toHaveLength(1);
    expect(roundSentences(report, report.rounds[0])).toEqual([
      '모든 표를 1순위 후보에게 한 표씩 셌어요.',
      '김하늘이 4표 가운데 3표를 얻어 과반인 3표 이상을 채웠어요.',
    ]);
  });

  it('표가 없는 후보가 탈락하면 옮길 표가 없다고 적는다', () => {
    // 김하늘 2, 박바다 2, 이산들 1, 최구름 0 → 최구름 탈락(옮길 표 없음)
    const report = rankedReport(
      { ...contest, allowBlank: false },
      counts({ ...contest, allowBlank: false }, [[0], [0], [1], [1], [2, 0]]),
    )!;
    expect(roundSentences(report, report.rounds[0])).toContain('이 후보에게는 옮길 표가 없어요.');
    expect(rankedHeadline(report)).toBe('김하늘 당선');
  });

  it('동률이면 누가 정하는지 적고, 정한 뒤에는 그 사실을 적는다', () => {
    const three = { ...contest, options: ['김하늘', '박바다', '이산들'], allowBlank: false };
    const c = counts(three, [
      [0, 1],
      [0, 2],
      [1, 0],
      [2, 1],
    ]);
    const tie = rankedReport(three, c)!;
    expect(rankedHeadline(tie)).toBe('동률이라 선거관리 기구의 결정이 필요해요');
    expect(roundSentences(tie, tie.rounds[0]).at(-1)).toBe(
      '과반인 3표 이상을 얻은 후보가 없는데, 표가 가장 적은 후보가 여럿이에요(박바다, 이산들). 누가 탈락할지는 선거관리 기구가 정해요.',
    );
    const decided = rankedReport(three, c, [1])!;
    expect(roundSentences(decided, decided.rounds[0])).toContain(
      '가장 적은 표가 같아서, 선거관리 기구가 정한 순서대로 탈락시켰어요.',
    );
    expect(rankedHeadline(decided)).toBe('김하늘 당선');
  });

  it('끝까지 과반이 나오지 않으면 그렇게 적는다', () => {
    // 분모가 유효표 전체(6표)인데 모두 2순위를 비워서, 끝까지 남은 후보도 과반(4표)에 못 미친다
    const valid = {
      ...contest,
      options: ['김하늘', '박바다', '이산들'],
      allowBlank: false,
      denominator: 'valid' as const,
      tieBreak: 'lookback' as const,
    };
    const report = rankedReport(valid, counts(valid, [[0], [0], [0], [1], [1], [2]]))!;
    expect(report.status).toBe('no-majority');
    expect(rankedHeadline(report)).toBe('과반을 얻은 후보가 없어요');
    expect(denominatorLabel(report)).toBe('유효표 전체');
    expect(roundSentences(report, report.rounds.at(-1)!).at(-1)).toMatch(
      /더 탈락시킬 후보도 없어요/,
    );
  });
});

describe('순위 선택 문항이 있는 선거', () => {
  const election = {
    contests: [contest, { title: '회칙 개정', options: ['찬성', '반대'] }],
  } as ElectionJson;

  it('다시 집계한 값을 한 줄로 줄인다: 순위 선택은 1순위 표만 센 값으로', () => {
    expect(countsSummary(election, [counts(contest, ballots), [7, 5]])).toBe(
      '1순위 기준 김하늘 4 · 박바다 3 · 이산들 3 · 최구름 1 / 찬성 7 · 반대 5',
    );
  });

  it('투표 방식 이름을 선거 정의에서 읽는다', () => {
    const one = (c: unknown, type?: string) =>
      methodLabel({
        election: { contests: [c] } as ElectionJson,
        contests: type ? [{ title: '', type, options: [] }] : undefined,
      });
    expect(one(contest, 'RANKED')).toBe('비밀투표 · 순위 선택');
    expect(one(contest)).toBe('비밀투표 · 순위 선택');
    expect(one({ options: ['찬성', '반대'] }, 'YES_NO')).toBe('비밀투표 · 찬반');
    expect(one({ options: ['김하늘', '박바다'] }, 'SINGLE')).toBe('비밀투표 · 1명 선택');
    expect(methodLabel({ election, contests: undefined })).toBe('비밀투표 · 2개 문항');
  });

  it('공표된 결과에서 동률을 푼 순서만 꺼낸다', () => {
    const outcome = { contests: [{ ranked: { order: [2, 1] } }, { title: '회칙 개정' }] };
    expect(rankedOrderOf(outcome, 0)).toEqual([2, 1]);
    expect(rankedOrderOf(outcome, 1)).toBeNull();
    expect(rankedOrderOf(outcome, 5)).toBeNull();
    expect(rankedOrderOf({ contests: [{ ranked: { order: null } }] }, 0)).toBeNull();
    expect(rankedOrderOf({ contests: [{ ranked: { order: ['a'] } }] }, 0)).toBeNull();
    expect(rankedOrderOf(null, 0)).toBeNull();
    expect(rankedOrderOf('당선', 0)).toBeNull();
  });
});
