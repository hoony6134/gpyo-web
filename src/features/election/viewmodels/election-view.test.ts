import { describe, expect, it } from 'vitest';

import { type Decision } from '@/features/election/models';

import {
  OPEN_BALLOT_NOTICE,
  decisionView,
  decisionsOf,
  electorateWord,
  endedNotice,
  forcedTallyLine,
  groupHex,
  impactText,
  isOpenBallot,
  isOpenElectorate,
  isHeadHex,
  isThreshold,
  keyModeLine,
  normalizeHex,
  verdictLine,
  lastExtension,
  materialsOf,
  milestoneName,
  milestoneProgress,
  milestoneText,
  milestonesOf,
  outcomeHeadline,
  phaseOf,
  votersToQuorum,
} from './election-view';

describe('강제로 개표한 선거를 알리는 문장', () => {
  it('기준에 못 미쳤다는 사실을 늘 적고, 결과가 나왔는지에 따라 때를 맞춘다', () => {
    for (const status of ['CLOSED', 'TALLIED', 'PUBLISHED', 'INVALIDATED', 'CLOSED_UNOPENED'])
      expect(forcedTallyLine(status, 50)).toContain('개표 기준 50%에 못 미쳤지만');
    expect(forcedTallyLine('CLOSED', 50)).toContain('강제로 개표하기로 했어요');
    expect(forcedTallyLine('PUBLISHED', 50)).toContain('강제로 개표한 결과예요');
    expect(forcedTallyLine('CLOSED_UNOPENED', 50)).toContain('개표하기로 했던 선거예요');
    expect(forcedTallyLine('CLOSED', null)).toContain('개표 기준에 못 미쳤지만');
  });
});

const policy = { kind: 'POLICY' as const, title: '정책자료집', url: 'https://example.org/p.pdf' };
const election = { contests: [{ title: '하우스장', options: ['김하늘', '박바다', '기권'] }] };
const contests = (first: unknown) => [
  {
    title: '하우스장',
    type: 'SINGLE',
    options: [
      { label: '김하늘', number: 1, materials: first },
      { label: '박바다', number: 2, materials: [] },
      { label: '기권', number: null },
    ],
  },
];
const of = (c: unknown, k: number, o: number) =>
  materialsOf({ election, contests: c } as Parameters<typeof materialsOf>[0], k, o);

describe('후보의 참고 자료', () => {
  it('선택지 순서대로 찾아 준다', () => {
    expect(of(contests([policy]), 0, 0)).toEqual([policy]);
    expect(of(contests([policy]), 0, 1)).toEqual([]);
    expect(of(contests([policy]), 0, 2)).toEqual([]);
    expect(of(contests([policy]), 1, 0)).toEqual([]);
  });

  it('서버가 주지 않으면 없는 것으로 본다', () => {
    expect(of(undefined, 0, 0)).toEqual([]);
    expect(of([], 0, 0)).toEqual([]);
  });

  it('https 링크가 아닌 것은 버린다', () => {
    expect(
      of(
        contests([{ ...policy, url: 'javascript:alert(1)' }, policy, { ...policy, kind: 'X' }]),
        0,
        0,
      ),
    ).toEqual([policy]);
    expect(of(contests('https://example.org'), 0, 0)).toEqual([]);
  });

  it('선택지 이름이 선거 정의와 다르면 붙이지 않는다', () => {
    const shifted = contests([policy]);
    shifted[0].options.reverse();
    expect(of(shifted, 0, 0)).toEqual([]);
    expect(of(shifted, 0, 2)).toEqual([]);
  });
});

describe('결과의 판정을 읽는 말', () => {
  const decision = (over: Partial<Decision>): Decision => ({
    rule: 'PLURALITY',
    subject: 'MOTION',
    result: 'ELECTED',
    winner: 0,
    leading: [0],
    cast: 10,
    valid: 9,
    abstain: 1,
    denominator: null,
    needed: null,
    votes: 6,
    ...over,
  });
  const options = ['김하늘', '박바다', '기권'];

  it('당선자의 이름과 득표를 알려 준다', () => {
    const view = decisionView(decision({}), options);
    expect(view.verdict).toBe('김하늘 당선');
    expect(view.detail).toContain('6표');
    expect(view.tone).toBe('positive');
  });

  it('찬반은 무엇을 묻는지에 따라 가결과 부결, 당선과 낙선으로 말한다', () => {
    const base = { rule: 'MAJORITY_VALID' as const, winner: null, needed: 5 };
    expect(decisionView(decision({ ...base, result: 'PASSED' }), ['찬성', '반대']).verdict).toBe(
      '가결',
    );
    expect(decisionView(decision({ ...base, result: 'REJECTED' }), ['찬성', '반대']).verdict).toBe(
      '부결',
    );
    const candidate = { ...base, subject: 'CANDIDATE' as const };
    expect(
      decisionView(decision({ ...candidate, result: 'PASSED' }), ['찬성', '반대']).verdict,
    ).toBe('당선');
    expect(
      decisionView(decision({ ...candidate, result: 'REJECTED' }), ['찬성', '반대']).verdict,
    ).toBe('낙선');
  });

  it('동률과 과반 미달은 당선자를 정하지 않고 경고로 보여 준다', () => {
    const tie = decisionView(decision({ result: 'TIE', winner: null, leading: [0, 1] }), options);
    expect(tie.verdict).toBe('동률');
    expect(tie.detail).toContain('김하늘, 박바다');
    expect(tie.tone).toBe('warning');
    const none = decisionView(
      decision({ result: 'NO_MAJORITY', rule: 'MAJORITY_CAST', winner: null, needed: 6 }),
      options,
    );
    expect(none.verdict).toBe('당선자 없음');
    expect(none.detail).toContain('6표가 필요했어요');
  });

  it('순위 선택 문항은 마지막 단계의 과반으로 당선을, 탈락자를 못 정한 동률을 따로 알린다', () => {
    const ranked = { rule: 'RANKED', subject: 'CANDIDATE', denominator: 10, needed: 6 } as const;
    const won = decisionView(decision({ ...ranked, winner: 1, leading: [1], votes: 6 }), options);
    expect(won.verdict).toBe('박바다 당선');
    expect(won.detail).toBe('6표를 얻었어요. 마지막 단계에 남은 표의 과반인 6표가 필요했어요.');
    const tie = decisionView(
      decision({ ...ranked, result: 'TIE', winner: null, leading: [0, 1], votes: 2 }),
      options,
    );
    expect(tie.verdict).toBe('동률');
    expect(tie.detail).toContain('김하늘, 박바다 가운데 누가 탈락할지');
    expect(tie.tone).toBe('warning');
  });

  it('문항이 하나면 그 판정을, 여럿이면 문항 수를 제목으로 쓴다', () => {
    const one = { decisions: [decision({})] };
    expect(outcomeHeadline(one, [{ options }])).toBe('김하늘 당선');
    expect(outcomeHeadline({ decisions: [decision({}), decision({})] }, [{ options }])).toBe(
      '2개 문항의 결과가 나왔어요',
    );
    // 옛 서버의 결과에는 판정이 없다
    expect(outcomeHeadline({ turnoutPct: 50 }, [{ options }])).toBeNull();
    expect(decisionsOf(null)).toEqual([]);
  });
});

describe('끝난 선거와 연장, 기명투표', () => {
  it('취소, 미개표 종결, 무효 처리에만 공고 문구가 있다', () => {
    for (const status of ['CLOSED_UNOPENED', 'CANCELLED', 'INVALIDATED'] as const)
      expect(endedNotice(status)?.title).toBeTruthy();
    for (const status of ['DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED'] as const)
      expect(endedNotice(status)).toBeNull();
    expect(phaseOf('CANCELLED')).toBe('ended');
  });

  it('가장 최근 연장을 찾는다', () => {
    const first = {
      round: 1,
      previousClosesAt: '2027-01-14T11:00:00Z',
      closesAt: '2027-01-14T13:00:00Z',
      reason: '투표율 미달',
      decidedAt: '2027-01-14T10:00:00Z',
    };
    const second = { ...first, round: 2, closesAt: '2027-01-14T15:00:00Z' };
    expect(lastExtension({ extensions: [first, second] })).toBe(second);
    expect(lastExtension({ extensions: [] })).toBeNull();
    expect(lastExtension(undefined)).toBeNull();
  });

  it('기명투표인지는 선거의 ballotType 으로만 정한다', () => {
    expect(isOpenBallot({ ballotType: 'OPEN' })).toBe(true);
    expect(isOpenBallot({ ballotType: 'SECRET' })).toBe(false);
    expect(isOpenBallot({})).toBe(false);
    expect(OPEN_BALLOT_NOTICE).toContain('이름과 함께 기록');
  });
});

describe('투표율 마일스톤', () => {
  const at = (percent: number, electorate: number, voted: number) => {
    const [m] = milestoneProgress([{ percent }], electorate, voted);
    return [m.reached, m.remaining];
  };

  it('도달 여부와 남은 사람 수를 개표 기준과 같은 셈법으로 정한다', () => {
    expect(at(50, 74, 0)).toEqual([false, 37]);
    expect(at(50, 74, 36)).toEqual([false, 1]);
    expect(at(50, 74, 37)).toEqual([true, 0]);
    // 선거인이 홀수면 절반을 넘겨야 50%다
    expect(at(50, 75, 37)).toEqual([false, 1]);
    expect(at(50, 75, 38)).toEqual([true, 0]);
    expect(at(100, 3, 3)).toEqual([true, 0]);
    expect(at(50, 10, 9)).toEqual([true, 0]);
  });

  it('소수 첫째 자리 퍼센트를 부동소수 오차 없이 견준다', () => {
    expect(at(33.3, 3, 0)).toEqual([false, 1]);
    expect(at(33.4, 3, 1)).toEqual([false, 1]);
    expect(at(66.7, 3, 2)).toEqual([false, 1]);
    expect(at(0.1, 1000, 1)).toEqual([true, 0]);
    expect(at(0.1, 1000, 0)).toEqual([false, 1]);
    // 0.7 * 10 은 부동소수로 7.000000000000001 이지만 7 로 센다
    expect(at(0.7, 1000, 7)).toEqual([true, 0]);
    expect(at(14.3, 7, 1)).toEqual([false, 1]);
    expect(at(14.2, 7, 1)).toEqual([true, 0]);
  });

  it('선거인이 없으면 도달하지 않은 것으로 본다', () => {
    expect(at(50, 0, 0)).toEqual([false, 0]);
  });

  it('상태를 읽는 말로 바꾼다', () => {
    expect(milestoneText({ percent: 50, reached: true, remaining: 0 })).toBe('마일스톤 50% 달성');
    expect(milestoneText({ percent: 50, reached: false, remaining: 37 })).toBe(
      '마일스톤 50%까지 37명 남았어요',
    );
    expect(
      milestoneText({ percent: 66.7, label: '총투표 성립', reached: false, remaining: 1234 }),
    ).toBe('총투표 성립 66.7%까지 1,234명 남았어요');
    // 선거인이 적어 인원수를 감추면 남은 수를 말하지 않는다
    expect(milestoneText({ percent: 50, reached: false })).toBe('마일스톤 50%에 아직 못 미쳤어요');
    expect(milestoneText({ percent: 50, reached: null })).toBe(
      '마일스톤 50%, 마감 뒤에 알 수 있어요',
    );
    expect(milestoneName({ percent: 75, label: ' 목표 ' })).toBe('목표 75%');
  });

  it('설정에서 마일스톤을 낮은 것부터 읽고, 잘못된 값은 버린다', () => {
    expect(milestonesOf(undefined)).toEqual([]);
    expect(milestonesOf({ milestones: 'x' })).toEqual([]);
    expect(
      milestonesOf({
        milestones: [
          { percent: 75, label: '목표' },
          { percent: 50 },
          { percent: 0 },
          null,
          { percent: 120 },
        ],
      }),
    ).toEqual([{ percent: 50 }, { percent: 75, label: '목표' }]);
  });
});

describe('명부 없는 선거', () => {
  it('방식에 따라 분모를 부르는 말이 달라진다', () => {
    expect(isOpenElectorate({ electorateMode: 'OPEN' })).toBe(true);
    expect(isOpenElectorate({ electorateMode: 'ROSTER' })).toBe(false);
    expect(isOpenElectorate({})).toBe(false);
    expect(isOpenElectorate(undefined)).toBe(false);
    expect(electorateWord({ electorateMode: 'OPEN' })).toBe('전체 학생');
    expect(electorateWord({})).toBe('선거인');
  });

  it('개표 기준까지 남은 사람은 무효 처리한 참여자를 빼고 센다', () => {
    const t = {
      status: 'OPEN' as const,
      opensAt: '',
      closesAt: '',
      pct: 9,
      quorumPct: 10,
      quorumMet: false,
      updatedAt: '',
      electorate: 1000,
      voted: 98,
    };
    expect(votersToQuorum(t)).toBe(2);
    expect(votersToQuorum({ ...t, invalid: 8, valid: 90 })).toBe(10);
  });

  it('무효 처리한 사람의 표가 결과에 미치는 범위를 한 문장으로 적는다', () => {
    const base = { title: '안건', margin: 40, atRisk: false, holds: true, worstCase: null };
    const options = ['찬성', '반대'];
    expect(impactText(base, 0, options)).toBe('무효 처리한 참여자가 없어요.');
    expect(impactText(base, 12, options)).toBe(
      '무효 처리한 12명의 표가 모두 지금 결과를 만든 쪽에 들어 있었다고 가정하고 빼도 결과는 같아요.',
    );
    expect(
      impactText(
        {
          ...base,
          atRisk: true,
          holds: false,
          worstCase: { result: 'REJECTED', winner: null, votes: 100, needed: 101 },
        },
        50,
        options,
      ),
    ).toBe(
      '무효 처리한 50명의 표가 모두 지금 결과를 만든 쪽에 들어 있었다고 가정하고 빼면 기준에 못 미치게 돼요.',
    );
    expect(
      impactText(
        {
          ...base,
          atRisk: true,
          holds: false,
          worstCase: { result: 'ELECTED', winner: 1, votes: 90, needed: null },
        },
        50,
        ['김하늘', '박바다'],
      ),
    ).toMatch(/박바다 당선으로 바뀌어요\.$/);
    expect(impactText({ ...base, holds: null, atRisk: true }, 50, options)).toMatch(
      /순위 선택은 단계마다 표가 옮겨 가서/,
    );
  });
});

describe('개표 위원 키의 방식을 알리는 말', () => {
  it('문턱 방식은 몇 명 중 몇 명인지, 전원 방식은 모두 모여야 한다고 알린다', () => {
    expect(keyModeLine({ mode: 'THRESHOLD', threshold: 3, trustees: 5 })).toBe(
      '개표 위원 5명 중 3명이 모이면 개표해요',
    );
    expect(keyModeLine({ mode: 'ALL', threshold: null, trustees: 3 })).toBe(
      '개표 위원 3명이 모두 모여야 개표해요',
    );
    expect(keyModeLine({ mode: 'THRESHOLD', threshold: 3, trustees: 3 })).toBe(
      '개표 위원 3명이 모두 모여야 개표해요',
    );
    // 위원이 아직 없거나, 기명투표이거나, 옛 서버라 값이 없다
    expect(keyModeLine({ mode: 'ALL', threshold: null, trustees: 0 })).toBeNull();
    expect(keyModeLine(null)).toBeNull();
    expect(keyModeLine(undefined)).toBeNull();
    expect(isThreshold({ mode: 'THRESHOLD', threshold: 2, trustees: 3 })).toBe(true);
    expect(isThreshold({ mode: 'ALL', threshold: null, trustees: 3 })).toBe(false);
    expect(isThreshold(undefined)).toBe(false);
  });

  it('견줄 값은 네 자씩 끊되 줄이지 않고, 사람이 적은 값은 띄어쓰기와 대소문자를 맞춰 견준다', () => {
    const hex = '0123456789abcdef'.repeat(4);
    expect(groupHex(hex).split(' ')).toHaveLength(16);
    expect(groupHex(hex).replaceAll(' ', '')).toBe(hex);
    expect(normalizeHex(` ${groupHex(hex).toUpperCase()}\n`)).toBe(hex);
    expect(isHeadHex(hex)).toBe(true);
    // 앞 16자만 같은 값은 같은 값이 아니다
    expect(isHeadHex(hex.slice(0, 16))).toBe(false);
    expect(normalizeHex(hex.slice(0, 16) + 'f'.repeat(48))).not.toBe(hex);
  });

  it('불만은 누가 누구에게서 틀린 조각을 받았다고 했는지와 확인한 결과를 말한다', () => {
    const who = (i: number) => `${i + 1}번`;
    expect(verdictLine({ by: 2, against: 0, atFault: 0 }, who)).toBe(
      '3번 위원이 1번 위원에게서 틀린 조각을 받았다고 알렸어요. 공개된 값으로 확인해 보니 조각이 정말 틀렸어요.',
    );
    expect(verdictLine({ by: 2, against: 0, atFault: 2 }, who)).toContain('조각은 맞았어요');
  });
});
