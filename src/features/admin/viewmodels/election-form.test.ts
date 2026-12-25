import { describe, expect, it } from 'vitest';

import {
  type MaterialDraft,
  candidatesOf,
  defaultElectionForm,
  materialDraftsOf,
  materialIssue,
  optionsOf,
  toCreateInput,
  validateElectionForm,
  withMaterials,
  withOptionsText,
} from './election-form';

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
  });

  it('순위 선택: 후보에 기호를 붙이고, 기권은 선택지가 아니라 문항 설정으로 보낸다', () => {
    const form = {
      ...filled(),
      contestType: 'RANKED' as const,
      optionsText: '김하늘\n박바다\n이산들',
    };
    expect(optionsOf(form)).toEqual(['김하늘', '박바다', '이산들']);
    expect(toCreateInput(form).contests[0]).toEqual({
      title: '제16대 G하우스장 선거',
      type: 'RANKED',
      options: [
        { label: '김하늘', number: 1 },
        { label: '박바다', number: 2 },
        { label: '이산들', number: 3 },
      ],
      ranked: { allowBlank: true, denominator: 'continuing', tieBreak: 'stop' },
    });
    expect(
      toCreateInput({
        ...form,
        abstain: false,
        rankedDenominator: 'valid',
        rankedTieBreak: 'lookback',
      }).contests[0].ranked,
    ).toEqual({ allowBlank: false, denominator: 'valid', tieBreak: 'lookback' });
    // 다른 유형에는 순위 설정을 보내지 않는다
    expect('ranked' in toCreateInput(filled()).contests[0]).toBe(false);
    expect('ranked' in toCreateInput({ ...filled(), contestType: 'YES_NO' }).contests[0]).toBe(
      false,
    );
  });

  it('순위 선택: 후보가 3명 이상이어야 하고, 표 한 장에 담을 수 있는 수를 넘을 수 없다', () => {
    const ranked = (n: number, abstain = true) => ({
      ...filled(),
      contestType: 'RANKED' as const,
      abstain,
      optionsText: Array.from({ length: n }, (_, i) => `후보 ${i + 1}`).join('\n'),
    });
    expect(validateElectionForm(ranked(2))).toEqual([
      '순위 선택은 후보가 3명 이상일 때 쓸 수 있어요. 후보를 한 줄에 하나씩 적어 주세요.',
    ]);
    expect(validateElectionForm(ranked(3))).toEqual([]);
    expect(validateElectionForm(ranked(15))).toEqual([]);
    expect(validateElectionForm(ranked(16))).toEqual(['순위 선택은 후보를 15명까지 둘 수 있어요.']);
    expect(validateElectionForm(ranked(16, false))).toEqual([]);
    expect(validateElectionForm(ranked(17, false))).toEqual([
      '순위 선택은 후보를 16명까지 둘 수 있어요.',
    ]);
  });

  it('순위 선택: 1명 선택에서 적어 둔 후보와 참고 자료를 그대로 쓴다', () => {
    const policy = {
      kind: 'POLICY' as const,
      title: '정책자료집',
      url: 'https://example.org/p.pdf',
    };
    const single = withMaterials({ ...filled(), optionsText: '김하늘\n박바다\n이산들' }, 1, [
      policy,
    ]);
    const ranked = { ...single, contestType: 'RANKED' as const };
    expect(candidatesOf(ranked)).toEqual(['김하늘', '박바다', '이산들']);
    expect(materialDraftsOf(ranked, 1)).toEqual([policy]);
    expect(toCreateInput(ranked).contests[0].options[1]).toEqual({
      label: '박바다',
      number: 2,
      detail: { materials: [policy] },
    });
    const edited = withMaterials(ranked, 2, [policy]);
    expect(materialDraftsOf({ ...edited, contestType: 'SINGLE' }, 2)).toEqual([policy]);
  });

  it('선거인이 30명 미만이면 실시간 갱신을 막는다', () => {
    const form = { ...filled(), turnoutVisibility: 'PUBLIC' as const, turnoutRefreshMin: 0 };
    expect(validateElectionForm(form, 29)).toHaveLength(1);
    expect(validateElectionForm(form, 30)).toEqual([]);
  });

  describe('후보별 참고 자료', () => {
    const policy: MaterialDraft = {
      kind: 'POLICY',
      title: ' 정책자료집 ',
      url: ' https://example.org/policy.pdf ',
    };
    const poster: MaterialDraft = {
      kind: 'POSTER',
      title: '포스터',
      url: 'https://example.org/poster.png',
    };

    it('자료가 있는 후보에만 detail.materials 를 싣고, 제목과 주소를 다듬어 보낸다', () => {
      const form = withMaterials(filled(), 1, [policy, { kind: 'OTHER', title: '', url: ' ' }]);
      expect(validateElectionForm(form)).toEqual([]);
      expect(toCreateInput(form).contests[0].options).toEqual([
        { label: '김하늘', number: 1 },
        {
          label: '박바다',
          number: 2,
          detail: {
            materials: [
              { kind: 'POLICY', title: '정책자료집', url: 'https://example.org/policy.pdf' },
            ],
          },
        },
        { label: '기권' },
      ]);
    });

    it('찬반에서는 찬성·반대에 붙이고, 유형을 바꿔도 적어 둔 자료가 섞이지 않는다', () => {
      const single = withMaterials(filled(), 0, [poster]);
      const yesNo = withMaterials({ ...single, contestType: 'YES_NO' }, 0, [policy]);
      expect(toCreateInput(yesNo).contests[0].options).toEqual([
        {
          label: '찬성',
          detail: {
            materials: [
              { kind: 'POLICY', title: '정책자료집', url: 'https://example.org/policy.pdf' },
            ],
          },
        },
        { label: '반대' },
        { label: '기권' },
      ]);
      expect(
        toCreateInput({ ...yesNo, contestType: 'SINGLE' }).contests[0].options[0].detail,
      ).toEqual({ materials: [poster] });
    });

    it('한 줄씩 확인한다: 빈 줄은 넘어가고, https 가 아닌 주소와 빠진 제목을 알려 준다', () => {
      expect(materialIssue({ kind: 'POLICY', title: '', url: '  ' })).toBeNull();
      expect(materialIssue(policy)).toBeNull();
      expect(materialIssue({ ...policy, url: 'http://example.org/a.pdf' })).toEqual({
        field: 'url',
        message: '주소는 https:// 로 시작해야 해요.',
      });
      expect(materialIssue({ ...policy, url: 'example.org/a.pdf' })?.field).toBe('url');
      expect(materialIssue({ ...policy, url: 'javascript:alert(1)' })?.field).toBe('url');
      expect(materialIssue({ ...policy, url: '' })?.field).toBe('url');
      expect(materialIssue({ ...policy, title: '' })?.field).toBe('title');
      expect(materialIssue({ ...policy, title: '가'.repeat(81) })?.field).toBe('title');
    });

    it('잘못된 자료가 있으면 어느 후보인지 알려 주고, 지금 유형이 아닌 쪽은 보지 않는다', () => {
      const bad = withMaterials(filled(), 1, [{ ...policy, url: 'http://example.org/a.pdf' }]);
      expect(validateElectionForm(bad)).toEqual(['참고 자료를 확인해 주세요: 박바다']);
      expect(validateElectionForm({ ...bad, contestType: 'YES_NO' })).toEqual([]);
      expect(toCreateInput({ ...bad, contestType: 'YES_NO' }).contests[0].options).toEqual([
        { label: '찬성' },
        { label: '반대' },
        { label: '기권' },
      ]);
    });

    it('후보마다 10개까지만 둔다', () => {
      const form = withMaterials(filled(), 0, Array<MaterialDraft>(12).fill(poster));
      expect(materialDraftsOf(form, 0)).toHaveLength(10);
      expect(toCreateInput(form).contests[0].options[0].detail?.materials).toHaveLength(10);
    });

    it('후보 목록을 고치면 자료가 제 후보를 따라간다', () => {
      let form = withMaterials(filled(), 0, [poster]);
      form = withMaterials(form, 1, [policy]);
      const of = (f: typeof form) =>
        toCreateInput(f).contests[0].options.map((o) => [
          o.label,
          (o.detail?.materials ?? []).map((m) => m.kind),
        ]);
      // 이름만 고침
      expect(of(withOptionsText(form, '김하늘\n박바다(G)'))).toEqual([
        ['김하늘', ['POSTER']],
        ['박바다(G)', ['POLICY']],
        ['기권', []],
      ]);
      // 순서를 바꿈
      expect(of(withOptionsText(form, '박바다\n김하늘'))).toEqual([
        ['박바다', ['POLICY']],
        ['김하늘', ['POSTER']],
        ['기권', []],
      ]);
      // 앞에 한 명을 끼워 넣음
      expect(of(withOptionsText(form, '이산\n김하늘\n박바다'))).toEqual([
        ['이산', []],
        ['김하늘', ['POSTER']],
        ['박바다', ['POLICY']],
        ['기권', []],
      ]);
      // 첫 후보를 지움
      expect(of(withOptionsText(form, '박바다'))).toEqual([
        ['박바다', ['POLICY']],
        ['기권', []],
      ]);
    });
  });
});
