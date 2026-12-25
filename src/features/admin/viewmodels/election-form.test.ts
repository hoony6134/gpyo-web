import { describe, expect, it } from 'vitest';

import { defaultElectionForm, toCreateInput, validateElectionForm } from './election-form';

const filled = () => ({
  ...defaultElectionForm(new Date('2027-01-13T03:00:00Z')),
  title: '제16대 G하우스장 선거',
  optionsText: '김하늘\n박바다\n',
  groupVersionId: 'gv1',
});

describe('선거 설정', () => {
  it('투표율 페이지의 기본값은 "만들지 않음"이다', () => {
    expect(defaultElectionForm().turnoutVisibility).toBe('NONE');
  });

  it('세 가지 공개 범위와 갱신 주기를 그대로 서버에 보낸다', () => {
    for (const turnoutVisibility of ['NONE', 'ELECTORATE', 'PUBLIC'] as const) {
      const input = toCreateInput({ ...filled(), turnoutVisibility, turnoutRefreshMin: 60 });
      expect(input.turnoutVisibility).toBe(turnoutVisibility);
      expect(input.turnoutRefreshMin).toBe(60);
    }
  });

  it('기권을 켜면 선택지 끝에 붙이고, 끄면 붙이지 않는다', () => {
    expect(toCreateInput(filled()).contests[0].options).toEqual([
      { label: '김하늘', number: 1 },
      { label: '박바다', number: 2 },
      { label: '기권' },
    ]);
    expect(toCreateInput({ ...filled(), abstain: false }).contests[0].options).toEqual([
      { label: '김하늘', number: 1 },
      { label: '박바다', number: 2 },
    ]);
    expect(toCreateInput({ ...filled(), contestType: 'YES_NO' }).contests[0].options).toEqual([
      { label: '찬성' },
      { label: '반대' },
      { label: '기권' },
    ]);
  });

  it('서버가 받는 모양으로 보낸다: 문항 유형, ISO 시각, 조기 종료 허용', () => {
    const input = toCreateInput({ ...filled(), allowEarlyClose: true, categoryFilter: ' G ' });
    expect(input.contests).toHaveLength(1);
    expect(input.contests[0].type).toBe('SINGLE');
    expect(input.contests[0].title).toBe('제16대 G하우스장 선거');
    expect(input.opensAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(new Date(input.closesAt).getTime()).toBeGreaterThan(new Date(input.opensAt).getTime());
    expect(input.rules.allowEarlyClose).toBe(true);
    expect(input.categoryFilter).toBe('G');
    expect(input.groupVersionId).toBe('gv1');
    expect(() => toCreateInput({ ...filled(), contestType: 'RANKED' })).toThrow();
  });

  it('개표 기준과 재투표 설정이 rules 로 들어간다', () => {
    const { rules, ballotType } = toCreateInput({ ...filled(), quorumPct: 40, revote: true });
    expect(rules.quorum).toEqual({ enabled: true, turnoutPct: 40 });
    expect(rules.revote).toBe(true);
    expect(ballotType).toBe('SECRET');
  });

  it('빠진 값과 잘못된 값을 알려 준다', () => {
    expect(validateElectionForm(filled())).toEqual([]);
    expect(validateElectionForm({ ...filled(), title: ' ' })).toHaveLength(1);
    expect(validateElectionForm({ ...filled(), closesAt: filled().opensAt })).toHaveLength(1);
    expect(validateElectionForm({ ...filled(), optionsText: '' })).toHaveLength(1);
    expect(validateElectionForm({ ...filled(), groupVersionId: '' })).toHaveLength(1);
    expect(validateElectionForm({ ...filled(), contestType: 'RANKED' })).not.toHaveLength(0);
  });

  it('선거인이 30명 미만이면 실시간 갱신을 막는다', () => {
    const form = { ...filled(), turnoutVisibility: 'PUBLIC' as const, turnoutRefreshMin: 0 };
    expect(validateElectionForm(form, 29)).toHaveLength(1);
    expect(validateElectionForm(form, 30)).toEqual([]);
  });
});
