import { describe, expect, it } from 'vitest';

import { type AdminStatus } from '@/features/admin/models';

import {
  type ElectionForm,
  type MaterialDraft,
  APPROVAL_GROUPS,
  approvalGroupsFor,
  approvalRulesOf,
  candidatesOf,
  defaultElectionForm,
  electorateTotalOf,
  keyThresholdAdvice,
  usesThreshold,
  formFromStatus,
  materialDraftsOf,
  materialIssue,
  milestoneIssue,
  otherApproversOf,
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

  it('공개 범위의 기본값은 지금까지처럼 "주소를 아는 누구나"이고, 고른 값을 그대로 서버에 보낸다', () => {
    expect(defaultElectionForm().visibility).toBe('PUBLIC');
    expect(toCreateInput(filled()).visibility).toBe('PUBLIC');
    for (const visibility of ['PUBLIC', 'MEMBERS', 'ELECTORATE'] as const)
      expect(toCreateInput({ ...filled(), visibility }).visibility).toBe(visibility);
  });

  it('초안을 다시 열면 저장한 공개 범위가 그대로다. 옛 서버가 값을 주지 않으면 누구나 보는 선거로 읽는다', () => {
    const input = toCreateInput({ ...filled(), visibility: 'ELECTORATE' });
    const status = {
      title: input.title,
      opensAt: input.opensAt,
      closesAt: input.closesAt,
      contests: [],
      rules: input.rules,
      groupVersionId: input.groupVersionId,
      categoryFilter: null,
      turnoutVisibility: input.turnoutVisibility,
      turnoutRefreshMin: input.turnoutRefreshMin,
    } as unknown as AdminStatus;
    expect(formFromStatus({ ...status, visibility: 'ELECTORATE' }).visibility).toBe('ELECTORATE');
    expect(formFromStatus(status).visibility).toBe('PUBLIC');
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

describe('기명투표, 당선 기준, 연장, 다자 승인', () => {
  it('기본은 비밀투표이고 혼자 처리하며, 고른 방식과 기준을 그대로 보낸다', () => {
    const base = toCreateInput(filled());
    expect(base.ballotType).toBe('SECRET');
    expect(base.contests[0].winRule).toEqual({ kind: 'PLURALITY' });
    expect(base.rules.extension).toEqual({ enabled: false, max: 0 });
    expect(base.rules.voterList).toEqual({ enabled: true, whileOpen: true });
    for (const g of APPROVAL_GROUPS)
      for (const kind of g.kinds) expect(otherApproversOf(base.approvalRules, kind)).toBe(0);

    const open = toCreateInput({
      ...filled(),
      ballotType: 'OPEN',
      contestType: 'YES_NO',
      yesNoSubject: 'CANDIDATE',
      winRule: { SINGLE: 'PLURALITY', YES_NO: 'TWO_THIRDS_VALID' },
      quorumEnabled: true,
      extensionEnabled: true,
      extensionMax: 3,
      voterListEnabled: false,
      voterListWhileOpen: false,
    });
    expect(open.ballotType).toBe('OPEN');
    expect(open.contests[0].winRule).toEqual({ kind: 'TWO_THIRDS_VALID', subject: 'CANDIDATE' });
    expect(open.rules.extension).toEqual({ enabled: true, max: 3 });
    expect(open.rules.voterList).toEqual({ enabled: false, whileOpen: false });
  });

  it('다른 승인자 수는 발의자를 한 명으로 세는 방식으로 보내서 0명부터 4명까지 고를 수 있다', () => {
    const approvals = { ...defaultElectionForm().approvals, extend: 1, close: 4, voters: 9 };
    const rules = approvalRulesOf(approvals);
    expect(rules.countProposer).toBe(true);
    expect(rules.EXTEND).toBe(2);
    expect(rules.EARLY_CLOSE).toBe(5);
    expect(rules.CANCEL).toBe(5);
    expect(rules.MANUAL_APPROVAL).toBe(1);
    expect(rules.FREEZE).toBe(1);
    expect(rules.FORCE_TALLY).toBe(1);
    // 상한(4명)을 넘는 값은 깎는다
    expect(rules.EXPORT_VOTER_LIST).toBe(5);
    expect(otherApproversOf(rules, 'EXTEND')).toBe(1);
    expect(otherApproversOf(rules, 'CANCEL')).toBe(4);
    expect(otherApproversOf(rules, 'MANUAL_APPROVAL')).toBe(0);
    // 발의자를 세지 않는 설정(서버 기본)은 적힌 수가 그대로 다른 승인자 수다
    expect(otherApproversOf({ EXTEND: 2 }, 'EXTEND')).toBe(2);
    expect(otherApproversOf({ EXTEND: 1 }, 'EXTEND')).toBe(0);
    expect(otherApproversOf(undefined, 'EXTEND')).toBe(0);
    // 강제 개표가 생기기 전에 확정한 선거는 미개표 종결의 수를 따르고, 확정에는 그런 규칙이 없다
    expect(otherApproversOf({ CLOSE_UNOPENED: 3, countProposer: true }, 'FORCE_TALLY')).toBe(2);
    expect(
      otherApproversOf({ CLOSE_UNOPENED: 3, FORCE_TALLY: 1, countProposer: true }, 'FORCE_TALLY'),
    ).toBe(0);
    expect(otherApproversOf({ CLOSE_UNOPENED: 3 }, 'FREEZE')).toBe(0);
  });

  it('연장은 개표 기준이 있어야 하고, 횟수와 승인자 수는 범위 안이어야 한다', () => {
    const errors = (over: object) => validateElectionForm({ ...filled(), ...over }, 100);
    expect(errors({ extensionEnabled: true, quorumEnabled: false })).toContain(
      '연장은 개표 기준이 있는 선거에서만 쓸 수 있어요.',
    );
    expect(errors({ extensionEnabled: true, quorumEnabled: true, extensionMax: 0 })).toContain(
      '연장 횟수는 1–10회 사이여야 해요.',
    );
    expect(errors({ extensionEnabled: true, quorumEnabled: true, extensionMax: 2 })).toEqual([]);
    expect(
      errors({ approvals: { ...defaultElectionForm().approvals, extend: 5 } }).some((e) =>
        e.startsWith('다른 승인자 수는'),
      ),
    ).toBe(true);
  });

  it('저장한 초안을 다시 열면 같은 입력값이 되고, 그대로 저장하면 같은 설정이 된다', () => {
    const form = {
      ...filled(),
      ballotType: 'OPEN' as const,
      contestTitle: '하우스장으로 누구를 선택하시겠어요?',
      winRule: { SINGLE: 'MAJORITY_CAST' as const, YES_NO: 'MAJORITY_VALID' as const },
      categoryFilter: 'G',
      quorumEnabled: true,
      quorumPct: 40,
      allowEarlyClose: true,
      extensionEnabled: true,
      extensionMax: 2,
      voterListEnabled: false,
      voterListWhileOpen: false,
      approvals: { ...defaultElectionForm().approvals, extend: 2, roster: 1, freeze: 1, force: 3 },
      revote: true,
      turnoutVisibility: 'PUBLIC' as const,
      turnoutRefreshMin: 60,
    };
    const withLinks = withMaterials(form, 0, [
      { kind: 'POLICY', title: '정책자료집', url: 'https://example.org/p.pdf' },
    ]);
    const input = toCreateInput(withLinks);
    const status = {
      id: 'e1',
      orgId: 'o1',
      title: input.title,
      status: 'DRAFT',
      opensAt: input.opensAt,
      closesAt: input.closesAt,
      contests: input.contests.map((c) => ({
        title: c.title,
        type: c.type,
        winRule: c.winRule,
        options: (c.options ?? []).map((o) => ({
          label: o.label,
          number: o.number ?? null,
          detail: o.detail ?? null,
        })),
      })),
      rules: input.rules,
      groupVersionId: input.groupVersionId,
      categoryFilter: input.categoryFilter ?? null,
      turnoutVisibility: input.turnoutVisibility,
      turnoutRefreshMin: input.turnoutRefreshMin,
      ballotType: input.ballotType,
      approvalRules: input.approvalRules,
    } as unknown as AdminStatus;
    const reopened = formFromStatus(status);
    expect(reopened.ballotType).toBe('OPEN');
    expect(reopened.optionsText).toBe('김하늘\n박바다');
    expect(reopened.approvals.extend).toBe(2);
    expect(materialDraftsOf(reopened, 0)).toEqual([
      { kind: 'POLICY', title: '정책자료집', url: 'https://example.org/p.pdf' },
    ]);
    expect(toCreateInput(reopened)).toEqual(input);
  });

  it('순위 선택 초안도 설정 그대로 다시 열리고, 기명투표와는 함께 쓸 수 없다', () => {
    const form: ElectionForm = {
      ...filled(),
      contestType: 'RANKED',
      optionsText: '김하늘\n박바다\n이산들',
      abstain: true,
      rankedDenominator: 'valid',
      rankedTieBreak: 'lookback',
    };
    expect(validateElectionForm(form)).toEqual([]);
    const input = toCreateInput(form);
    expect(input.contests[0].winRule).toBeUndefined();
    const status = {
      id: 'e1',
      orgId: 'o1',
      title: input.title,
      status: 'DRAFT',
      opensAt: input.opensAt,
      closesAt: input.closesAt,
      contests: input.contests.map((c) => ({
        title: c.title,
        type: c.type,
        ranked: { depth: 2, ...c.ranked },
        options: c.options.map((o) => ({ label: o.label, number: o.number ?? null, detail: null })),
      })),
      rules: input.rules,
      groupVersionId: input.groupVersionId,
      categoryFilter: null,
      turnoutVisibility: input.turnoutVisibility,
      turnoutRefreshMin: input.turnoutRefreshMin,
      ballotType: input.ballotType,
      approvalRules: input.approvalRules,
    } as unknown as AdminStatus;
    const reopened = formFromStatus(status);
    expect(reopened.contestType).toBe('RANKED');
    expect(reopened.optionsText).toBe('김하늘\n박바다\n이산들');
    expect([reopened.abstain, reopened.rankedDenominator, reopened.rankedTieBreak]).toEqual([
      true,
      'valid',
      'lookback',
    ]);
    expect(toCreateInput(reopened)).toEqual(input);
    expect(validateElectionForm({ ...form, ballotType: 'OPEN' })).toContain(
      '순위 선택은 비밀투표에서만 쓸 수 있어요. 안건 유형이나 투표 방식을 바꿔 주세요.',
    );
  });
});

describe('투표율 마일스톤 입력', () => {
  const base = filled;

  it('개표 기준 없이도 마일스톤을 보낼 수 있고, 낮은 것부터 정리한다', () => {
    const form = {
      ...base(),
      quorumEnabled: false,
      milestones: [
        { percent: '75', label: ' 총투표 성립 ' },
        { percent: '33.3', label: '' },
      ],
    };
    expect(validateElectionForm(form)).toEqual([]);
    const { rules } = toCreateInput(form);
    expect(rules.quorum.enabled).toBe(false);
    expect(rules.milestones).toEqual([{ percent: 33.3 }, { percent: 75, label: '총투표 성립' }]);
  });

  it('마일스톤이 없으면 빈 목록을 보낸다', () => {
    expect(toCreateInput(base()).rules.milestones).toEqual([]);
  });

  it('한 줄의 잘못을 알려 준다', () => {
    const issue = (percent: string, label = '') => milestoneIssue({ percent, label });
    expect(issue('50')).toBeNull();
    expect(issue('0.1')).toBeNull();
    expect(issue('100')).toBeNull();
    expect(issue('')).toBe('투표율을 적어 주세요.');
    expect(issue('0')).toBe('투표율은 0보다 크고 100 이하여야 해요.');
    expect(issue('100.1')).toBe('투표율은 0보다 크고 100 이하여야 해요.');
    expect(issue('33.33')).toBe('투표율은 소수 첫째 자리까지 숫자로 적어 주세요.');
    expect(issue('절반')).toBe('투표율은 소수 첫째 자리까지 숫자로 적어 주세요.');
    expect(issue('-5')).toBe('투표율은 소수 첫째 자리까지 숫자로 적어 주세요.');
    expect(issue('50', '가'.repeat(20))).toBeNull();
    expect(issue('50', '가'.repeat(21))).toBe('이름은 20자까지 적을 수 있어요.');
    const twice = [
      { percent: '50', label: '' },
      { percent: '50.0', label: '' },
    ];
    expect(milestoneIssue(twice[0], twice)).toBe('같은 투표율의 마일스톤이 또 있어요.');
  });

  it('잘못된 마일스톤이나 여섯 개째는 저장을 막는다', () => {
    expect(
      validateElectionForm({ ...base(), milestones: [{ percent: '', label: '목표' }] }),
    ).toEqual(['마일스톤을 확인해 주세요.']);
    const six = Array.from({ length: 6 }, (_, i) => ({ percent: String(i + 1), label: '' }));
    expect(validateElectionForm({ ...base(), milestones: six })).toEqual([
      '마일스톤은 5개까지 둘 수 있어요.',
    ]);
    expect(validateElectionForm({ ...base(), milestones: six.slice(0, 5) })).toEqual([]);
  });
});

describe('명부 없는 선거', () => {
  const open = () => ({
    ...filled(),
    groupVersionId: '',
    electorateMode: 'OPEN' as const,
    electorateTotal: '1,820',
    electorateNote: '2027년 1학기 학사 통계',
  });

  it('기본은 선거인 명부로 하는 선거이고, 명단과 분류를 보낸다', () => {
    expect(defaultElectionForm().electorateMode).toBe('ROSTER');
    const input = toCreateInput({ ...filled(), categoryFilter: ' G ' });
    expect(input.electorateMode).toBe('ROSTER');
    expect(input.groupVersionId).toBe('gv1');
    expect(input.categoryFilter).toBe('G');
    expect(input.electorateTotal).toBeUndefined();
  });

  it('전체 학생 수와 출처를 보내고, 명단은 보내지 않는다', () => {
    const input = toCreateInput({ ...open(), groupVersionId: 'gv1', categoryFilter: 'G' });
    expect(input.electorateMode).toBe('OPEN');
    expect(input.electorateTotal).toBe(1820);
    expect(input.electorateNote).toBe('2027년 1학기 학사 통계');
    expect(input.groupVersionId ?? null).toBeNull();
    expect(input.categoryFilter ?? null).toBeNull();
  });

  it('전체 학생 수는 1 이상의 정수만 받는다', () => {
    const of = (electorateTotal: string) => electorateTotalOf({ electorateTotal });
    expect(of('1820')).toBe(1820);
    expect(of(' 1,820 ')).toBe(1820);
    expect(of('1')).toBe(1);
    expect(of('0')).toBeNull();
    expect(of('')).toBeNull();
    expect(of('18.5')).toBeNull();
    expect(of('-3')).toBeNull();
    expect(of('천팔백')).toBeNull();
  });

  it('전체 학생 수나 출처가 없으면 저장을 막고, 명단은 고르지 않아도 된다', () => {
    expect(validateElectionForm(open())).toEqual([]);
    expect(validateElectionForm({ ...open(), electorateTotal: '' })).toHaveLength(1);
    expect(validateElectionForm({ ...open(), electorateNote: '  ' })).toHaveLength(1);
    expect(validateElectionForm({ ...filled(), groupVersionId: '' }).length).toBeGreaterThan(0);
  });

  it('수동 승인 묶음은 숨기고, 명부 변경은 참여자 무효 처리로 부른다', () => {
    const roster = approvalGroupsFor('ROSTER');
    const openGroups = approvalGroupsFor('OPEN');
    expect(roster.map((g) => g.key)).toEqual(APPROVAL_GROUPS.map((g) => g.key));
    expect(openGroups.map((g) => g.key)).not.toContain('manual');
    // 강제 개표는 개표 기준을 둔 선거에만 있다
    expect(approvalGroupsFor('ROSTER', false).map((g) => g.key)).not.toContain('force');
    expect(openGroups.find((g) => g.key === 'roster')?.label).toBe(
      '참여자를 무효로 처리하거나 되돌리기',
    );
    expect(openGroups.find((g) => g.key === 'voters')?.label).toBe('참여자 목록 보기');
    expect(roster.find((g) => g.key === 'voters')?.label).toBe('누가 아직 투표하지 않았는지 보기');
  });

  it('저장해 둔 초안의 방식과 전체 학생 수를 다시 채운다', () => {
    const form = formFromStatus({
      ...({} as AdminStatus),
      title: '학생 총투표',
      opensAt: '2027-03-02T00:00:00.000Z',
      closesAt: '2027-03-05T09:00:00.000Z',
      contests: [
        { title: '안건', type: 'YES_NO', options: [{ label: '찬성' }, { label: '반대' }] },
      ],
      rules: {},
      electorateMode: 'OPEN',
      electorateTotal: 1820,
      electorateNote: '학사 통계',
    } as AdminStatus);
    expect(form.electorateMode).toBe('OPEN');
    expect(form.electorateTotal).toBe('1820');
    expect(form.electorateNote).toBe('학사 통계');
  });
});

describe('한 번에 연장할 수 있는 시간', () => {
  it('켜면 분으로 바꿔 보내고, 끄면 보내지 않는다', () => {
    const on = toCreateInput({
      ...filled(),
      extensionEnabled: true,
      extensionLimitEnabled: true,
      extensionHours: 48,
    });
    expect(on.rules.extension.maxMinutes).toBe(2880);
    const off = toCreateInput({ ...filled(), extensionEnabled: true });
    expect(off.rules.extension.maxMinutes).toBeUndefined();
  });

  it('1시간보다 짧거나 상한을 넘으면 저장을 막는다', () => {
    const of = (extensionHours: number) =>
      validateElectionForm({
        ...filled(),
        extensionEnabled: true,
        extensionLimitEnabled: true,
        extensionHours,
      });
    expect(of(24)).toEqual([]);
    expect(of(0)).toHaveLength(1);
    expect(of(721)).toHaveLength(1);
  });
});

describe('개표 위원 키의 방식 (문턱 방식은 실험 기능)', () => {
  it('기본은 전원 참여이고, 그때는 방식을 보내지 않아 예전 요청과 같다', () => {
    const form = filled();
    expect(form.keyMode).toBe('ALL');
    const input = toCreateInput(form);
    expect('keyMode' in input).toBe(false);
    expect('keyThreshold' in input).toBe(false);
    expect(validateElectionForm(form)).toEqual([]);
  });

  it('문턱 방식을 고르면 방식과 필요한 위원 수를 보낸다', () => {
    const input = toCreateInput({ ...filled(), keyMode: 'THRESHOLD', keyThreshold: 3 });
    expect(input).toMatchObject({ keyMode: 'THRESHOLD', keyThreshold: 3 });
  });

  it('문턱 방식이던 초안을 전원 참여로 되돌릴 때만 ALL 을 보낸다', () => {
    expect(toCreateInput(filled(), 'THRESHOLD')).toMatchObject({ keyMode: 'ALL' });
    expect('keyThreshold' in toCreateInput(filled(), 'THRESHOLD')).toBe(false);
  });

  it('기명투표에는 개표 위원이 없어 방식을 보내지 않는다', () => {
    const form = { ...filled(), ballotType: 'OPEN' as const, keyMode: 'THRESHOLD' as const };
    expect(usesThreshold(form)).toBe(false);
    expect('keyThreshold' in toCreateInput(form)).toBe(false);
    // 문턱 방식이던 초안을 기명투표로 바꾸면 방식도 되돌린다
    expect(toCreateInput(form, 'THRESHOLD')).toMatchObject({ keyMode: 'ALL' });
  });

  it('필요한 위원 수는 2명부터 32명까지다. 1명은 받지 않는다', () => {
    const of = (keyThreshold: number) =>
      validateElectionForm({ ...filled(), keyMode: 'THRESHOLD', keyThreshold });
    expect(of(2)).toEqual([]);
    expect(of(32)).toEqual([]);
    for (const bad of [1, 0, 33, 2.5]) expect(of(bad).join(' ')).toContain('2명에서 32명');
    // 전원 참여일 때는 이 값을 보지 않는다
    expect(validateElectionForm({ ...filled(), keyThreshold: 1 })).toEqual([]);
  });

  it('위원 수에 비춰 주의를 준다: 전원이 필요하면 이점이 없고, 위원이 모자라면 시작할 수 없다', () => {
    expect(keyThresholdAdvice(2, undefined)).toBeNull();
    expect(keyThresholdAdvice(2, 0)).toBeNull();
    expect(keyThresholdAdvice(3, 5)).toBeNull();
    expect(keyThresholdAdvice(3, 3)).toContain('이점이 없어요');
    expect(keyThresholdAdvice(4, 3)).toContain('시작할 수 없어요');
  });

  it('저장된 초안에서 방식을 되읽는다. 옛 서버가 방식을 주지 않으면 전원 참여다', () => {
    const base = {
      title: 't',
      ballotType: 'SECRET',
      contests: [{ title: '', options: ['찬성', '반대'], type: 'YES_NO' }],
      rules: {},
      trustees: [],
      turnoutVisibility: 'PUBLIC',
      turnoutRefreshMin: 60,
    };
    const threshold = formFromStatus({
      ...base,
      keyMode: { mode: 'THRESHOLD', threshold: 3, trustees: 5 },
    } as unknown as AdminStatus);
    expect([threshold.keyMode, threshold.keyThreshold]).toEqual(['THRESHOLD', 3]);
    const old = formFromStatus(base as unknown as AdminStatus);
    expect([old.keyMode, old.keyThreshold]).toEqual(['ALL', 2]);
  });
});
