import { dayjs } from '@/common/lib';
import {
  MAX_MATERIALS,
  type Material,
  type MaterialIssue,
  type MaterialKind,
  isMaterial,
  parseMaterial,
  safeMaterials,
} from '@/common/utils';
import {
  type AdminStatus,
  type ApprovalKind,
  type ApprovalRules,
  type BallotType,
  type CreateElectionInput,
  type ElectionVisibility,
  type ElectorateMode,
  type KeyMode,
  type OptionInput,
  type RankedDenominator,
  type RankedTieBreak,
  type TurnoutVisibility,
  type WinRule,
  type WinRuleKind,
  MAX_APPROVERS,
} from '@/features/admin/models';
import { MAX_MILESTONES, MILESTONE_LABEL_MAX, milestonesOf } from '@/features/election/viewmodels';

/** 화면에서 고르는 안건 유형 */
export type FormContestType = 'SINGLE' | 'YES_NO' | 'RANKED';

/** 순위 선택에 필요한 후보 수. 표 한 장에 순위 조합마다 칸이 하나씩 있어서(최대 256칸) 위쪽에도 한도가 있다. */
export const RANKED_MIN_CANDIDATES = 3;
export const rankedMaxCandidates = (abstain: boolean) => (abstain ? 15 : 16);

/** 참고 자료 한 줄의 입력값. 제목과 주소가 모두 비어 있으면 없는 줄로 친다. */
export type MaterialDraft = { kind: MaterialKind; title: string; url: string };

/**
 * 다자 승인을 거는 행위 묶음. 화면에서는 한 줄이 한 묶음이고, 서버에는 행위마다 같은 수를 보낸다.
 */
export const APPROVAL_GROUPS = [
  {
    key: 'freeze',
    label: '설정과 명부 확정',
    openLabel: '설정 확정',
    /** 확정 전에는 초안을 고칠 수 있는 사람이 이 수도 바꿀 수 있다. 막지 못하는 것을 숨기지 않는다 */
    description:
      '확정하기 전에는 초안을 고칠 수 있는 사람이 이 수도 바꿀 수 있어요. 바꾸면 감사 기록에 남아요.',
    kinds: ['FREEZE'],
  },
  { key: 'manual', label: '이의신청을 승인해 명부에 넣기', kinds: ['MANUAL_APPROVAL'] },
  {
    key: 'roster',
    label: '확정한 뒤에 명부를 고치거나 선거인 제외하기',
    /** 명부 없는 선거에서는 같은 설정이 참여자 무효 처리에 쓰인다 */
    openLabel: '참여자를 무효로 처리하거나 되돌리기',
    kinds: ['ROSTER_CHANGE_AFTER_FREEZE'],
  },
  { key: 'extend', label: '투표 기간 연장', kinds: ['EXTEND'] },
  { key: 'close', label: '조기 종료와 취소', kinds: ['EARLY_CLOSE', 'CANCEL'] },
  { key: 'force', label: '개표 기준에 못 미쳤을 때 강제로 개표하기', kinds: ['FORCE_TALLY'] },
  { key: 'void', label: '미개표 종결과 무효 처리', kinds: ['CLOSE_UNOPENED', 'INVALIDATE'] },
  {
    key: 'voters',
    label: '누가 아직 투표하지 않았는지 보기',
    openLabel: '참여자 목록 보기',
    kinds: ['EXPORT_VOTER_LIST'],
  },
] as const satisfies readonly {
  key: string;
  label: string;
  openLabel?: string;
  description?: string;
  kinds: readonly ApprovalKind[];
}[];
export type ApprovalGroupKey = (typeof APPROVAL_GROUPS)[number]['key'];

/** 명부 없는 선거에 해당하지 않는 승인 묶음: 넣어 줄 명부가 없다 */
const ROSTER_ONLY_GROUPS: readonly ApprovalGroupKey[] = ['manual'];

/** 이 선거 방식에서 화면에 보여 줄 승인 묶음과 그 이름. 강제 개표는 개표 기준을 둔 선거에만 있다 */
export const approvalGroupsFor = (mode: ElectorateMode, quorum = true) =>
  APPROVAL_GROUPS.filter(
    (g) =>
      (mode !== 'OPEN' || !ROSTER_ONLY_GROUPS.includes(g.key)) && (quorum || g.key !== 'force'),
  ).map((g) => ({
    key: g.key,
    label: mode === 'OPEN' && 'openLabel' in g ? g.openLabel : g.label,
    description: 'description' in g ? g.description : undefined,
  }));

export const ELECTORATE_TOTAL_MAX = 10_000_000;
export const ELECTORATE_NOTE_MAX = 200;
/** 한 번에 연장할 수 있는 시간의 상한(시간) */
export const EXTENSION_HOURS_MAX = 720;

/** 발의한 사람 말고 승인해 줄 수 있는 사람 수의 상한 */
export const MAX_OTHER_APPROVERS = MAX_APPROVERS - 1;

/**
 * 발의한 사람 말고 더 필요한 승인 수. 서버(gpyo-api 의 approvalsBeyondProposer)와 같은 계산이다.
 * 설정에 없으면 0 = 혼자 처리. 강제 개표가 생기기 전에 확정한 선거는 미개표 종결의 수를 따른다.
 */
export function otherApproversOf(rules: ApprovalRules | undefined, kind: ApprovalKind): number {
  const n = rules?.[kind] ?? (kind === 'FORCE_TALLY' ? rules?.CLOSE_UNOPENED : undefined);
  if (typeof n !== 'number' || !Number.isInteger(n) || n <= 1) return 0;
  const capped = Math.min(n, MAX_APPROVERS);
  return rules?.countProposer === true ? capped - 1 : capped;
}

/**
 * 화면의 "다른 승인자 수"를 서버 설정으로. 발의자를 한 명으로 세는 방식(countProposer)으로 보내서
 * 0명(혼자 처리)부터 4명까지 빠짐없이 고를 수 있게 한다.
 */
export function approvalRulesOf(approvals: Record<ApprovalGroupKey, number>): ApprovalRules {
  const rules: ApprovalRules = { countProposer: true };
  for (const g of APPROVAL_GROUPS) {
    const others = Math.max(0, Math.min(MAX_OTHER_APPROVERS, Math.trunc(approvals[g.key] || 0)));
    for (const kind of g.kinds) rules[kind] = others + 1;
  }
  return rules;
}

/** 안건 유형별로 고를 수 있는 당선·가결 기준. 첫 번째가 기본값이다. */
export const WIN_RULE_CHOICES: Record<
  'SINGLE' | 'YES_NO',
  { value: WinRuleKind; label: string }[]
> = {
  SINGLE: [
    { value: 'PLURALITY', label: '가장 많이 얻은 후보' },
    { value: 'MAJORITY_VALID', label: '유효 투표의 과반' },
    { value: 'MAJORITY_CAST', label: '투표한 사람의 과반' },
    { value: 'MAJORITY_ELECTORATE', label: '전체 선거인의 과반' },
  ],
  YES_NO: [
    { value: 'MAJORITY_VALID', label: '유효 투표의 과반' },
    { value: 'MAJORITY_CAST', label: '투표한 사람의 과반' },
    { value: 'MAJORITY_ELECTORATE', label: '전체 선거인의 과반' },
    { value: 'TWO_THIRDS_VALID', label: '유효 투표의 3분의 2 이상' },
  ],
};

/** 선거 설정 화면의 입력값 */
export type ElectionForm = {
  title: string;
  opensAt: string; // datetime-local
  closesAt: string;
  /** SECRET: 비밀투표, OPEN: 기명투표 */
  ballotType: BallotType;
  /** 개표 위원 키의 방식(비밀투표만). THRESHOLD 는 실험 기능이다 */
  keyMode: KeyMode;
  /** 문턱 방식에서 개표에 필요한 위원 수 */
  keyThreshold: number;
  contestTitle: string;
  contestType: FormContestType;
  /** 당선·가결 기준. 안건 유형마다 따로 둔다 */
  winRule: Record<'SINGLE' | 'YES_NO', WinRuleKind>;
  /** 찬반이 묻는 것: 안건이면 가결·부결, 후보면 당선·낙선 */
  yesNoSubject: 'MOTION' | 'CANDIDATE';
  optionsText: string;
  /**
   * 후보별 참고 자료. 후보를 직접 적는 유형(1명 선택, 순위 선택)과 찬반을 따로 두고,
   * 그 유형의 후보(기권을 뺀 선택지) 순서에 맞춘다. 유형을 바꿨다 돌아와도 적어 둔 자료가 남는다.
   */
  materials: Record<'SINGLE' | 'YES_NO', MaterialDraft[][]>;
  /** 순위 선택: 과반을 따지는 분모 */
  rankedDenominator: RankedDenominator;
  /** 순위 선택: 최저 득표가 같을 때 */
  rankedTieBreak: RankedTieBreak;
  /** ROSTER: 선거인 명부에 있는 사람만, OPEN: 로그인한 모든 사용자 */
  electorateMode: ElectorateMode;
  groupVersionId: string;
  categoryFilter: string;
  /** 명부 없는 선거: 전체 학생 수(입력하는 동안에는 글자 그대로)와 그 출처 */
  electorateTotal: string;
  electorateNote: string;
  quorumEnabled: boolean;
  quorumPct: number;
  /** 투표율 마일스톤. 입력하는 동안에는 글자 그대로 둔다 */
  milestones: MilestoneDraft[];
  allowEarlyClose: boolean;
  extensionEnabled: boolean;
  /** 연장할 수 있는 횟수 (1–10) */
  extensionMax: number;
  /** 한 번에 늘릴 수 있는 시간을 따로 정할지. 끄면 처음 정한 투표 기간까지 */
  extensionLimitEnabled: boolean;
  /** 한 번에 늘릴 수 있는 시간(시간 단위) */
  extensionHours: number;
  /** 투표자 명단(누가 투표했는지) 추출을 허용할지 */
  voterListEnabled: boolean;
  /** 투표 중에도 참여 현황(명부 없는 선거는 참여자)을 볼 수 있는지. 끄면 투표가 끝난 뒤에만 */
  voterListWhileOpen: boolean;
  /** 발의한 사람 말고 더 필요한 승인자 수 (0 = 혼자 처리) */
  approvals: Record<ApprovalGroupKey, number>;
  errorLimitEnabled: boolean;
  errorLimitPct: number;
  revote: boolean;
  abstain: boolean;
  shuffle: boolean;
  objectionEnabled: boolean;
  objectionHours: number;
  showQuorumProgress: boolean;
  turnoutVisibility: TurnoutVisibility;
  turnoutRefreshMin: number;
  /** 공개 범위: 공고와 결과를 누가 볼 수 있는지 */
  visibility: ElectionVisibility;
};

export { MAX_MILESTONES };

/** 마일스톤 한 줄의 입력값 */
export type MilestoneDraft = { percent: string; label: string };

/** 마일스톤 한 줄에서 잘못된 곳. 없으면 null. 서버(gpyo-api 의 parseMilestones)와 같은 규칙이다. */
export function milestoneIssue(m: MilestoneDraft, all: MilestoneDraft[] = [m]): string | null {
  const text = m.percent.trim();
  if (!text) return '투표율을 적어 주세요.';
  if (!/^\d{1,3}(\.\d)?$/.test(text)) return '투표율은 소수 첫째 자리까지 숫자로 적어 주세요.';
  const percent = Number(text);
  if (!(percent > 0 && percent <= 100)) return '투표율은 0보다 크고 100 이하여야 해요.';
  if (all.filter((x) => Number(x.percent.trim()) === percent).length > 1)
    return '같은 투표율의 마일스톤이 또 있어요.';
  if ([...m.label.trim()].length > MILESTONE_LABEL_MAX)
    return `이름은 ${MILESTONE_LABEL_MAX}자까지 적을 수 있어요.`;
  return null;
}

/** 서버에 보내는 마일스톤: 낮은 것부터, 이름이 비면 뺀다 */
export const milestonesToSend = (drafts: MilestoneDraft[]) =>
  drafts
    .map((m) => ({
      percent: Number(m.percent.trim()),
      ...(m.label.trim() ? { label: m.label.trim() } : {}),
    }))
    .sort((a, b) => a.percent - b.percent);

const local = (d: dayjs.Dayjs) => d.format('YYYY-MM-DDTHH:mm');

/** 문턱 방식에서 개표에 필요한 위원 수의 범위. 한 명이면 위원 누구든 혼자 표를 열 수 있어 받지 않는다 */
export const MIN_KEY_THRESHOLD = 2;
export const MAX_TRUSTEES = 32;

/** 문턱 방식을 쓰는 선거인지. 기명투표에는 개표 위원이 없어 방식이 없다 */
export const usesThreshold = (form: Pick<ElectionForm, 'ballotType' | 'keyMode'>): boolean =>
  form.ballotType === 'SECRET' && form.keyMode === 'THRESHOLD';

/**
 * 문턱 방식의 설정을 위원 수에 비춰 본 주의. 막지는 않는다(위원은 나중에 지정한다).
 * trustees 는 지금 지정된 개표 위원 수이고, 아직 모르면 주지 않는다.
 */
export function keyThresholdAdvice(threshold: number, trustees?: number): string | null {
  if (trustees === undefined || trustees === 0) return null;
  if (threshold > trustees)
    return `지금 지정한 개표 위원은 ${trustees}명이에요. ${threshold}명이 필요하다고 정하면 위원을 더 지정하기 전에는 키 절차를 시작할 수 없어요.`;
  if (threshold === trustees)
    return `개표 위원 ${trustees}명이 모두 필요해요. 전원 참여와 마찬가지로 한 명이라도 키를 잃으면 개표할 수 없어서, 문턱 방식을 쓰는 이점이 없어요.`;
  return null;
}

/** 하우스장 선거 프리셋에 맞춘 기본값. 투표율 페이지는 "만들지 않음"이 기본이다. */
export function defaultElectionForm(now = new Date()): ElectionForm {
  const start = dayjs(now).add(1, 'day').hour(8).minute(0).second(0);
  return {
    title: '',
    opensAt: local(start),
    closesAt: local(start.hour(20)),
    ballotType: 'SECRET',
    keyMode: 'ALL',
    keyThreshold: MIN_KEY_THRESHOLD,
    contestTitle: '',
    contestType: 'SINGLE',
    winRule: { SINGLE: 'PLURALITY', YES_NO: 'MAJORITY_VALID' },
    yesNoSubject: 'MOTION',
    optionsText: '',
    materials: { SINGLE: [], YES_NO: [] },
    rankedDenominator: 'continuing',
    rankedTieBreak: 'stop',
    electorateMode: 'ROSTER',
    groupVersionId: '',
    categoryFilter: '',
    electorateTotal: '',
    electorateNote: '',
    quorumEnabled: true,
    quorumPct: 33,
    milestones: [],
    allowEarlyClose: false,
    extensionEnabled: false,
    extensionMax: 1,
    extensionLimitEnabled: false,
    extensionHours: 24,
    voterListEnabled: true,
    voterListWhileOpen: true,
    approvals: {
      freeze: 0,
      manual: 0,
      roster: 0,
      extend: 0,
      close: 0,
      force: 0,
      void: 0,
      voters: 0,
    },
    errorLimitEnabled: true,
    errorLimitPct: 10,
    revote: false,
    abstain: true,
    shuffle: false,
    objectionEnabled: true,
    objectionHours: 24,
    showQuorumProgress: true,
    turnoutVisibility: 'NONE',
    turnoutRefreshMin: 10,
    visibility: 'PUBLIC',
  };
}

export const ABSTAIN = '기권';

/** 참고 자료를 담아 두는 칸. 순위 선택은 1명 선택과 같은 후보 목록을 쓴다. */
const materialSlot = (type: FormContestType): 'SINGLE' | 'YES_NO' =>
  type === 'YES_NO' ? 'YES_NO' : 'SINGLE';

/**
 * 투표용지에 실리는 선택지. 순위 선택에서는 기권이 선택지가 아니다:
 * 아무 순위도 적지 않은 표가 기권이고, 받을지 말지는 문항 설정(allowBlank)으로 보낸다.
 */
export function optionsOf(form: ElectionForm): string[] {
  const base =
    form.contestType === 'YES_NO'
      ? ['찬성', '반대']
      : form.optionsText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter((s) => s && s !== ABSTAIN);
  return form.abstain && form.contestType !== 'RANKED' ? [...base, ABSTAIN] : base;
}

/** 참고 자료를 붙일 수 있는 선택지: 기권을 뺀 후보(찬반이면 찬성·반대) */
export const candidatesOf = (form: ElectionForm): string[] =>
  optionsOf(form).filter((o) => o !== ABSTAIN);

/** 지금 안건 유형에서 후보 i 에 적어 둔 자료 */
export const materialDraftsOf = (form: ElectionForm, i: number): MaterialDraft[] =>
  form.materials[materialSlot(form.contestType)][i] ?? [];

export const emptyMaterial = (): MaterialDraft => ({ kind: 'POLICY', title: '', url: '' });

const isBlank = (m: MaterialDraft) => !m.title.trim() && !m.url.trim();

/** 한 줄에서 잘못된 곳. 빈 줄이거나 맞으면 null. */
export function materialIssue(m: MaterialDraft): MaterialIssue | null {
  if (isBlank(m)) return null;
  const parsed = parseMaterial(m);
  return isMaterial(parsed) ? null : parsed;
}

/** 서버에 보낼 자료: 빈 줄을 빼고, 제목과 주소를 다듬는다. 잘못된 줄은 그대로 보내 서버가 거르게 둔다. */
function materialsToSend(drafts: MaterialDraft[]): Material[] {
  return drafts
    .filter((m) => !isBlank(m))
    .map((m) => {
      const parsed = parseMaterial(m);
      return isMaterial(parsed) ? parsed : { ...m, title: m.title.trim(), url: m.url.trim() };
    });
}

/** 후보 i 의 자료를 바꾼 입력값 */
export function withMaterials(form: ElectionForm, i: number, next: MaterialDraft[]): ElectionForm {
  const slot = materialSlot(form.contestType);
  const all = [...form.materials[slot]];
  while (all.length <= i) all.push([]);
  all[i] = next.slice(0, MAX_MATERIALS);
  return { ...form, materials: { ...form.materials, [slot]: all } };
}

/**
 * 후보 목록(한 줄에 하나)을 고친 입력값. 자료가 제 후보를 따라가게 한다:
 * 이름이 그대로인 후보는 줄이 옮겨져도 자료가 따라가고, 같은 줄에서 이름만 고친 후보는 자료를 그대로 둔다.
 */
export function withOptionsText(form: ElectionForm, optionsText: string): ElectionForm {
  const next = { ...form, optionsText };
  const before = candidatesOf({ ...form, contestType: 'SINGLE' });
  const after = candidatesOf({ ...next, contestType: 'SINGLE' });
  const old = form.materials.SINGLE;
  const moved = after.map((label, i) => {
    const from = before.indexOf(label);
    if (from >= 0) return old[from] ?? [];
    return before[i] !== undefined && !after.includes(before[i]) ? (old[i] ?? []) : [];
  });
  return { ...next, materials: { ...form.materials, SINGLE: moved } };
}

/** 적어 둔 전체 학생 수. 1 이상의 정수가 아니면 null */
export function electorateTotalOf(form: Pick<ElectionForm, 'electorateTotal'>): number | null {
  const text = form.electorateTotal.trim().replaceAll(',', '');
  if (!/^\d{1,8}$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= ELECTORATE_TOTAL_MAX ? n : null;
}

/** 입력값에서 잘못된 곳을 찾는다. 없으면 빈 배열. */
export function validateElectionForm(form: ElectionForm, electorate?: number): string[] {
  const errors: string[] = [];
  if (!form.title.trim()) errors.push('선거 이름을 적어 주세요.');
  if (!dayjs(form.opensAt).isValid() || !dayjs(form.closesAt).isValid())
    errors.push('시작과 종료 시각을 정해 주세요.');
  else if (!dayjs(form.closesAt).isAfter(form.opensAt)) errors.push('종료가 시작보다 뒤여야 해요.');
  const candidates = optionsOf(form).filter((o) => o !== ABSTAIN);
  if (form.contestType === 'RANKED') {
    const max = rankedMaxCandidates(form.abstain);
    if (candidates.length < RANKED_MIN_CANDIDATES)
      errors.push(
        '순위 선택은 후보가 3명 이상일 때 쓸 수 있어요. 후보를 한 줄에 하나씩 적어 주세요.',
      );
    else if (candidates.length > max) errors.push(`순위 선택은 후보를 ${max}명까지 둘 수 있어요.`);
  } else if (candidates.length < (form.contestType === 'YES_NO' ? 2 : 1))
    errors.push('후보(선택지)를 한 줄에 하나씩 적어 주세요.');
  if (form.contestType === 'RANKED' && form.ballotType === 'OPEN')
    errors.push('순위 선택은 비밀투표에서만 쓸 수 있어요. 안건 유형이나 투표 방식을 바꿔 주세요.');
  if (
    usesThreshold(form) &&
    !(
      Number.isInteger(form.keyThreshold) &&
      form.keyThreshold >= MIN_KEY_THRESHOLD &&
      form.keyThreshold <= MAX_TRUSTEES
    )
  )
    errors.push(
      `개표에 필요한 위원 수는 ${MIN_KEY_THRESHOLD}명에서 ${MAX_TRUSTEES}명 사이여야 해요. 한 명이면 위원 누구든 혼자 표를 열 수 있어요.`,
    );
  if (new Set(candidates).size !== candidates.length) errors.push('같은 선택지가 두 번 있어요.');
  const badMaterials = candidates.filter((_, i) =>
    materialDraftsOf(form, i).some((m) => materialIssue(m)),
  );
  if (badMaterials.length) errors.push(`참고 자료를 확인해 주세요: ${badMaterials.join(', ')}`);
  const open = form.electorateMode === 'OPEN';
  if (open) {
    if (electorateTotalOf(form) === null)
      errors.push('전체 학생 수를 1 이상의 숫자로 적어 주세요.');
    if (!form.electorateNote.trim())
      errors.push('전체 학생 수를 어디에서 확인했는지 출처를 적어 주세요.');
    else if ([...form.electorateNote.trim()].length > ELECTORATE_NOTE_MAX)
      errors.push(`출처는 ${ELECTORATE_NOTE_MAX}자까지 적을 수 있어요.`);
  } else if (!form.groupVersionId.trim()) errors.push('명단 버전을 골라 주세요.');
  if (form.quorumEnabled && !(form.quorumPct > 0 && form.quorumPct <= 100))
    errors.push('개표 기준은 1–100% 사이여야 해요.');
  if (form.milestones.length > MAX_MILESTONES)
    errors.push(`마일스톤은 ${MAX_MILESTONES}개까지 둘 수 있어요.`);
  else if (form.milestones.some((m) => milestoneIssue(m, form.milestones)))
    errors.push('마일스톤을 확인해 주세요.');
  if (form.extensionEnabled && !form.quorumEnabled)
    errors.push('연장은 개표 기준이 있는 선거에서만 쓸 수 있어요.');
  if (
    form.extensionEnabled &&
    !(Number.isInteger(form.extensionMax) && form.extensionMax >= 1 && form.extensionMax <= 10)
  )
    errors.push('연장 횟수는 1–10회 사이여야 해요.');
  if (
    form.extensionEnabled &&
    form.extensionLimitEnabled &&
    !(
      Number.isInteger(form.extensionHours) &&
      form.extensionHours >= 1 &&
      form.extensionHours <= EXTENSION_HOURS_MAX
    )
  )
    errors.push(`한 번에 늘릴 수 있는 시간은 1–${EXTENSION_HOURS_MAX}시간 사이여야 해요.`);
  if (
    Object.values(form.approvals).some(
      (n) => !Number.isInteger(n) || n < 0 || n > MAX_OTHER_APPROVERS,
    )
  )
    errors.push(`다른 승인자 수는 0–${MAX_OTHER_APPROVERS}명 사이여야 해요.`);
  // 인원이 적으면 실시간 갱신으로 방금 누가 투표했는지 짐작할 수 있다 (DESIGN 8.7)
  const size = open ? (electorateTotalOf(form) ?? undefined) : electorate;
  if (
    form.turnoutVisibility !== 'NONE' &&
    form.turnoutRefreshMin === 0 &&
    size !== undefined &&
    size < 30
  )
    errors.push(
      open
        ? '전체 학생 수가 30명 미만이면 실시간 갱신을 고를 수 없어요.'
        : '선거인이 30명 미만이면 실시간 갱신을 고를 수 없어요.',
    );
  return errors;
}

/**
 * 서버에 보내는 선택지. 후보에는 기호(1부터)를 붙이고, 찬반과 기권에는 붙이지 않는다.
 * 참고 자료가 있는 후보에만 `detail.materials` 를 싣는다.
 */
export function optionInputsOf(form: ElectionForm): OptionInput[] {
  return optionsOf(form).map((label, i) => {
    if (label === ABSTAIN) return { label };
    const materials = materialsToSend(materialDraftsOf(form, i));
    return {
      label,
      ...(form.contestType !== 'YES_NO' ? { number: i + 1 } : {}),
      ...(materials.length ? { detail: { materials } } : {}),
    };
  });
}

/**
 * 서버에 보내는 값. 초안을 고칠 때도 같은 모양으로 보내므로, 쓰지 않는 쪽(명단 또는 전체 학생 수)은
 * null 로 보내 지운다.
 * previousKeyMode 는 고치는 초안의 지금 방식이다. 방식은 문턱 방식을 고르거나 문턱 방식에서 되돌릴 때만 보낸다:
 * 보내지 않으면 서버는 전원 방식으로 만들고, 고칠 때는 그대로 둔다.
 */
export function toCreateInput(
  form: ElectionForm,
  previousKeyMode: KeyMode = 'ALL',
): CreateElectionInput {
  const open = form.electorateMode === 'OPEN';
  const threshold = usesThreshold(form);
  return {
    ...(threshold
      ? { keyMode: 'THRESHOLD' as const, keyThreshold: form.keyThreshold }
      : previousKeyMode === 'THRESHOLD'
        ? { keyMode: 'ALL' as const }
        : {}),
    title: form.title.trim(),
    opensAt: dayjs(form.opensAt).toISOString(),
    closesAt: dayjs(form.closesAt).toISOString(),
    contests: [
      {
        title: form.contestTitle.trim() || form.title.trim(),
        type: form.contestType,
        options: optionInputsOf(form),
        ...(form.contestType === 'RANKED'
          ? {
              ranked: {
                allowBlank: form.abstain,
                denominator: form.rankedDenominator,
                tieBreak: form.rankedTieBreak,
              },
            }
          : { winRule: winRuleOf(form) }),
      },
    ],
    rules: {
      quorum: { enabled: form.quorumEnabled, turnoutPct: form.quorumPct },
      allowEarlyClose: form.allowEarlyClose,
      onShortfall: 'COMMITTEE',
      extension: form.extensionEnabled
        ? {
            enabled: true,
            max: form.extensionMax,
            ...(form.extensionLimitEnabled ? { maxMinutes: form.extensionHours * 60 } : {}),
          }
        : { enabled: false, max: 0 },
      voterList: { enabled: form.voterListEnabled, whileOpen: form.voterListWhileOpen },
      errorLimitPct: form.errorLimitEnabled ? form.errorLimitPct : null,
      revote: form.revote,
      abstain: form.abstain,
      shuffleOptions: form.shuffle,
      objectionHours: form.objectionEnabled ? form.objectionHours : null,
      showQuorumProgress: form.showQuorumProgress,
      milestones: milestonesToSend(form.milestones),
    },
    electorateMode: form.electorateMode,
    ...(open
      ? {
          electorateTotal: electorateTotalOf(form),
          electorateNote: form.electorateNote.trim(),
        }
      : {
          groupVersionId: form.groupVersionId.trim(),
          ...(form.categoryFilter.trim() ? { categoryFilter: form.categoryFilter.trim() } : {}),
        }),
    turnoutVisibility: form.turnoutVisibility,
    turnoutRefreshMin: form.turnoutRefreshMin,
    visibility: form.visibility,
    ballotType: form.ballotType,
    approvalRules: approvalRulesOf(form.approvals),
  };
}

function winRuleOf(form: ElectionForm): WinRule {
  if (form.contestType === 'YES_NO')
    return { kind: form.winRule.YES_NO, subject: form.yesNoSubject };
  return { kind: form.contestType === 'SINGLE' ? form.winRule.SINGLE : 'PLURALITY' };
}

const isChoice = (type: 'SINGLE' | 'YES_NO', kind: unknown): kind is WinRuleKind =>
  WIN_RULE_CHOICES[type].some((c) => c.value === kind);

/**
 * 저장된 초안을 설정 화면의 입력값으로 되돌린다. 초안 고치기에서 쓴다.
 * 이 화면이 다루는 것은 문항 하나다. 문항이 여럿이면 첫 문항만 읽는다.
 */
export function formFromStatus(status: AdminStatus): ElectionForm {
  const base = defaultElectionForm();
  const contest = status.contests[0];
  const type: FormContestType =
    contest?.type === 'YES_NO' ? 'YES_NO' : contest?.type === 'RANKED' ? 'RANKED' : 'SINGLE';
  const slot = materialSlot(type);
  const ranked = (contest?.ranked ?? {}) as {
    allowBlank?: unknown;
    denominator?: unknown;
    tieBreak?: unknown;
  };
  const options = contest?.options ?? [];
  const candidates = options.filter((o) => o.label !== ABSTAIN);
  const rules = status.rules ?? {};
  const win = (contest?.winRule ?? {}) as { kind?: unknown; subject?: unknown };
  const drafts = candidates.map((o) =>
    safeMaterials(o.detail?.materials).map((m) => ({ kind: m.kind, title: m.title, url: m.url })),
  );
  const minutes = rules.extension?.enabled ? rules.extension.maxMinutes : undefined;
  const hours =
    typeof minutes === 'number' && minutes > 0
      ? Math.min(EXTENSION_HOURS_MAX, Math.max(1, Math.ceil(minutes / 60)))
      : null;
  const approvals = { ...base.approvals };
  for (const g of APPROVAL_GROUPS)
    approvals[g.key] = Math.min(
      MAX_OTHER_APPROVERS,
      Math.max(...g.kinds.map((k) => otherApproversOf(status.approvalRules, k))),
    );
  return {
    ...base,
    title: status.title,
    opensAt: local(dayjs(status.opensAt)),
    closesAt: local(dayjs(status.closesAt)),
    ballotType: status.ballotType === 'OPEN' ? 'OPEN' : 'SECRET',
    keyMode: status.keyMode?.mode === 'THRESHOLD' ? 'THRESHOLD' : 'ALL',
    keyThreshold: status.keyMode?.threshold ?? base.keyThreshold,
    contestTitle: contest && contest.title !== status.title ? contest.title : '',
    contestType: type,
    optionsText: type === 'YES_NO' ? '' : candidates.map((o) => o.label).join('\n'),
    materials: { ...base.materials, [slot]: drafts },
    winRule: {
      ...base.winRule,
      ...(type !== 'RANKED' && isChoice(type, win.kind) ? { [type]: win.kind } : {}),
    },
    rankedDenominator:
      ranked.denominator === 'valid' || ranked.denominator === 'counted'
        ? ranked.denominator
        : base.rankedDenominator,
    rankedTieBreak: ranked.tieBreak === 'lookback' ? 'lookback' : base.rankedTieBreak,
    yesNoSubject: win.subject === 'CANDIDATE' ? 'CANDIDATE' : 'MOTION',
    electorateMode: status.electorateMode === 'OPEN' ? 'OPEN' : 'ROSTER',
    groupVersionId: status.groupVersionId ?? '',
    categoryFilter: status.categoryFilter ?? '',
    electorateTotal: status.electorateTotal != null ? String(status.electorateTotal) : '',
    electorateNote: status.electorateNote ?? '',
    quorumEnabled: rules.quorum?.enabled === true,
    quorumPct: rules.quorum?.turnoutPct ?? base.quorumPct,
    milestones: milestonesOf(rules).map((m) => ({
      percent: String(m.percent),
      label: m.label ?? '',
    })),
    allowEarlyClose: rules.allowEarlyClose === true,
    extensionEnabled: rules.extension?.enabled === true,
    extensionMax:
      rules.extension?.enabled && Number.isInteger(rules.extension.max) && rules.extension.max! >= 1
        ? Math.min(rules.extension.max!, 10)
        : base.extensionMax,
    extensionLimitEnabled: hours !== null,
    extensionHours: hours ?? base.extensionHours,
    voterListEnabled: rules.voterList?.enabled !== false,
    voterListWhileOpen: rules.voterList?.whileOpen !== false,
    approvals,
    errorLimitEnabled: rules.errorLimitPct != null,
    errorLimitPct: rules.errorLimitPct ?? base.errorLimitPct,
    revote: rules.revote === true,
    abstain:
      type === 'RANKED' ? ranked.allowBlank === true : options.some((o) => o.label === ABSTAIN),
    shuffle: rules.shuffleOptions === true,
    objectionEnabled: rules.objectionHours != null,
    objectionHours: rules.objectionHours ?? base.objectionHours,
    showQuorumProgress: rules.showQuorumProgress !== false,
    turnoutVisibility: status.turnoutVisibility,
    turnoutRefreshMin: status.turnoutRefreshMin,
    visibility: status.visibility ?? base.visibility,
  };
}
