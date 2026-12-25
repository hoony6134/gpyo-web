import { dayjs } from '@/common/lib';
import {
  MAX_MATERIALS,
  type Material,
  type MaterialIssue,
  type MaterialKind,
  isMaterial,
  parseMaterial,
} from '@/common/utils';
import {
  type CreateElectionInput,
  type OptionInput,
  type RankedDenominator,
  type RankedTieBreak,
  type TurnoutVisibility,
} from '@/features/admin/models';

/** 화면에서 고르는 안건 유형 */
export type FormContestType = 'SINGLE' | 'YES_NO' | 'RANKED';

/** 순위 선택에 필요한 후보 수. 표 한 장에 순위 조합마다 칸이 하나씩 있어서(최대 256칸) 위쪽에도 한도가 있다. */
export const RANKED_MIN_CANDIDATES = 3;
export const rankedMaxCandidates = (abstain: boolean) => (abstain ? 15 : 16);

/** 참고 자료 한 줄의 입력값. 제목과 주소가 모두 비어 있으면 없는 줄로 친다. */
export type MaterialDraft = { kind: MaterialKind; title: string; url: string };

/** 선거 설정 화면의 입력값 */
export type ElectionForm = {
  title: string;
  opensAt: string; // datetime-local
  closesAt: string;
  contestTitle: string;
  contestType: FormContestType;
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
  groupVersionId: string;
  categoryFilter: string;
  quorumEnabled: boolean;
  quorumPct: number;
  allowEarlyClose: boolean;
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
};

const local = (d: dayjs.Dayjs) => d.format('YYYY-MM-DDTHH:mm');

/** 하우스장 선거 프리셋에 맞춘 기본값. 투표율 페이지는 "만들지 않음"이 기본이다. */
export function defaultElectionForm(now = new Date()): ElectionForm {
  const start = dayjs(now).add(1, 'day').hour(8).minute(0).second(0);
  return {
    title: '',
    opensAt: local(start),
    closesAt: local(start.hour(20)),
    contestTitle: '',
    contestType: 'SINGLE',
    optionsText: '',
    materials: { SINGLE: [], YES_NO: [] },
    rankedDenominator: 'continuing',
    rankedTieBreak: 'stop',
    groupVersionId: '',
    categoryFilter: '',
    quorumEnabled: true,
    quorumPct: 33,
    allowEarlyClose: false,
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
  if (new Set(candidates).size !== candidates.length) errors.push('같은 선택지가 두 번 있어요.');
  const badMaterials = candidates.filter((_, i) =>
    materialDraftsOf(form, i).some((m) => materialIssue(m)),
  );
  if (badMaterials.length) errors.push(`참고 자료를 확인해 주세요: ${badMaterials.join(', ')}`);
  if (!form.groupVersionId.trim()) errors.push('명단 버전을 골라 주세요.');
  if (form.quorumEnabled && !(form.quorumPct > 0 && form.quorumPct <= 100))
    errors.push('개표 기준은 1–100% 사이여야 해요.');
  // 인원이 적으면 실시간 갱신으로 방금 누가 투표했는지 짐작할 수 있다 (DESIGN 8.7)
  if (
    form.turnoutVisibility !== 'NONE' &&
    form.turnoutRefreshMin === 0 &&
    electorate !== undefined &&
    electorate < 30
  )
    errors.push('선거인이 30명 미만이면 실시간 갱신을 고를 수 없어요.');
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

export function toCreateInput(form: ElectionForm): CreateElectionInput {
  return {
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
          : {}),
      },
    ],
    rules: {
      quorum: { enabled: form.quorumEnabled, turnoutPct: form.quorumPct },
      allowEarlyClose: form.allowEarlyClose,
      onShortfall: 'COMMITTEE',
      extension: { enabled: false, max: 0 },
      errorLimitPct: form.errorLimitEnabled ? form.errorLimitPct : null,
      revote: form.revote,
      abstain: form.abstain,
      shuffleOptions: form.shuffle,
      objectionHours: form.objectionEnabled ? form.objectionHours : null,
      showQuorumProgress: form.showQuorumProgress,
    },
    groupVersionId: form.groupVersionId.trim(),
    ...(form.categoryFilter.trim() ? { categoryFilter: form.categoryFilter.trim() } : {}),
    turnoutVisibility: form.turnoutVisibility,
    turnoutRefreshMin: form.turnoutRefreshMin,
    ballotType: 'SECRET',
  };
}
