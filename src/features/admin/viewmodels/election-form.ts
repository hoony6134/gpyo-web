import { dayjs } from '@/common/lib';
import {
  type CreateElectionInput,
  type OptionInput,
  type TurnoutVisibility,
} from '@/features/admin/models';

/** 화면에서 고르는 안건 유형. 순위 투표는 서버가 아직 받지 않는다. */
export type FormContestType = 'SINGLE' | 'YES_NO' | 'RANKED';

/** 선거 설정 화면의 입력값 */
export type ElectionForm = {
  title: string;
  opensAt: string; // datetime-local
  closesAt: string;
  contestTitle: string;
  contestType: FormContestType;
  optionsText: string;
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

export function optionsOf(form: ElectionForm): string[] {
  const base =
    form.contestType === 'YES_NO'
      ? ['찬성', '반대']
      : form.optionsText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter((s) => s && s !== ABSTAIN);
  return form.abstain ? [...base, ABSTAIN] : base;
}

/** 입력값에서 잘못된 곳을 찾는다. 없으면 빈 배열. */
export function validateElectionForm(form: ElectionForm, electorate?: number): string[] {
  const errors: string[] = [];
  if (!form.title.trim()) errors.push('선거 이름을 적어 주세요.');
  if (!dayjs(form.opensAt).isValid() || !dayjs(form.closesAt).isValid())
    errors.push('시작과 종료 시각을 정해 주세요.');
  else if (!dayjs(form.closesAt).isAfter(form.opensAt)) errors.push('종료가 시작보다 뒤여야 해요.');
  if (form.contestType === 'RANKED') errors.push('순위 투표는 준비 중이에요.');
  const candidates = optionsOf(form).filter((o) => o !== ABSTAIN);
  if (candidates.length < (form.contestType === 'YES_NO' ? 2 : 1))
    errors.push('후보(선택지)를 한 줄에 하나씩 적어 주세요.');
  if (new Set(candidates).size !== candidates.length) errors.push('같은 선택지가 두 번 있어요.');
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

/** 서버에 보내는 선택지. 후보에는 기호(1부터)를 붙이고, 찬반과 기권에는 붙이지 않는다. */
export function optionInputsOf(form: ElectionForm): OptionInput[] {
  return optionsOf(form).map((label, i) =>
    form.contestType === 'SINGLE' && label !== ABSTAIN ? { label, number: i + 1 } : { label },
  );
}

export function toCreateInput(form: ElectionForm): CreateElectionInput {
  if (form.contestType === 'RANKED') throw new Error('순위 투표는 준비 중이에요.');
  return {
    title: form.title.trim(),
    opensAt: dayjs(form.opensAt).toISOString(),
    closesAt: dayjs(form.closesAt).toISOString(),
    contests: [
      {
        title: form.contestTitle.trim() || form.title.trim(),
        type: form.contestType,
        options: optionInputsOf(form),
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
