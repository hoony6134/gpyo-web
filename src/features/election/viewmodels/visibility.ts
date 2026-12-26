import { isHttpError } from '@/common/lib';
import {
  type ElectionStatus,
  type ElectionVisibility,
  type TurnoutVisibility,
} from '@/features/election/models';

/** 공개 범위의 선택지. 좁은 것이 아니라 넓은 것부터 적는다: 기본값이 맨 앞이다. */
export const VISIBILITY_CHOICES: {
  value: ElectionVisibility;
  label: string;
  description: string;
}[] = [
  {
    value: 'PUBLIC',
    label: '주소를 아는 누구나',
    description: '주소만 알면 로그인하지 않아도 공고와 결과를 볼 수 있어요.',
  },
  {
    value: 'MEMBERS',
    label: '로그인한 사용자',
    description: '전자투표시스템에 로그인한 사람만 공고와 결과를 볼 수 있어요.',
  },
  {
    value: 'ELECTORATE',
    label: '선거인과 관리자만',
    description:
      '이 선거의 선거인, 개표 위원, 관리자와 참관인만 볼 수 있어요. 다른 사람에게는 없는 선거처럼 보여요.',
  },
];

/** 명부 없는 선거에서는 로그인한 학생 모두가 선거인이라, 가장 좁은 범위도 로그인한 사용자와 같다. */
export const OPEN_ELECTORATE_VISIBILITY_NOTE =
  '명부 없는 선거에서는 로그인한 학생 모두가 선거인이에요. 그래서 “선거인과 관리자만”을 골라도 로그인한 학생은 모두 볼 수 있어요.';

/** 옛 서버는 값을 주지 않는다. 그때는 지금까지처럼 누구나 본다. */
export const visibilityOf = (
  e: { visibility?: ElectionVisibility | null } | undefined | null,
): ElectionVisibility => e?.visibility ?? 'PUBLIC';

export const isRestricted = (e: { visibility?: ElectionVisibility | null } | undefined | null) =>
  visibilityOf(e) !== 'PUBLIC';

export const visibilityLabel = (v: ElectionVisibility) =>
  VISIBILITY_CHOICES.find((c) => c.value === v)?.label ?? v;

export const visibilityDescription = (v: ElectionVisibility) =>
  VISIBILITY_CHOICES.find((c) => c.value === v)?.description ?? '';

/**
 * 공개 범위를 좁혔을 때 잃는 것. 설정 화면과 관리 화면에서 같은 말로 알린다.
 * 투표함의 공개 기록은 주소를 아는 사람이면 받을 수 있어서 "비밀"이라고 하지 않는다.
 */
export function visibilityCaveat(v: ElectionVisibility): string | null {
  if (v === 'PUBLIC') return null;
  const who = v === 'MEMBERS' ? '로그인하지 않은 사람' : '선거인이 아닌 사람';
  return `${who}은 결과가 맞는지 스스로 확인할 수 없어요. 확인하게 하려면 공개 기록 파일을 따로 건네줘야 해요. 투표함의 공개 기록은 목록이나 링크로 안내하지 않을 뿐이라, 주소를 알게 된 사람에게까지 숨겨지지는 않아요.`;
}

/** 가장 좁은 범위에서는 명부에 없는 사람이 선거를 볼 수 없으니 이의신청도 할 수 없다. */
export const ELECTORATE_REQUEST_NOTE =
  '명부에서 빠진 사람은 이 선거를 볼 수 없어서 이의신청도 할 수 없어요. 빠진 사람은 관리자가 명부에 직접 넣어 줘야 해요.';

const WIDTH: Record<ElectionVisibility, number> = { ELECTORATE: 0, MEMBERS: 1, PUBLIC: 2 };

/** 결과를 공표했거나 끝난 선거. 서버(gpyo-api 의 VISIBILITY_SETTLED)와 같은 목록이다. */
const SETTLED: readonly ElectionStatus[] = [
  'PUBLISHED',
  'CONFIRMED',
  'CLOSED_UNOPENED',
  'CANCELLED',
  'INVALIDATED',
];

export const visibilitySettled = (status: ElectionStatus | string) =>
  (SETTLED as readonly string[]).includes(status);

/**
 * 지금 상태에서 고를 수 있는 공개 범위인지. 결과를 공표했거나 끝난 선거는 넓히는 것만 된다:
 * 이미 공고한 것을 거둘 수는 없다.
 */
export const canSetVisibility = (
  status: ElectionStatus | string,
  from: ElectionVisibility,
  to: ElectionVisibility,
) => !visibilitySettled(status) || WIDTH[to] >= WIDTH[from];

export const isNarrowing = (from: ElectionVisibility, to: ElectionVisibility) =>
  WIDTH[to] < WIDTH[from];

/** 범위를 바꾸기 전에 한 번 더 알리는 말 */
export function visibilityChangeNote(from: ElectionVisibility, to: ElectionVisibility): string {
  if (isNarrowing(from, to))
    return '좁히면 범위 밖의 사람은 지금부터 이 선거를 볼 수 없어요. 이미 주소나 공개 기록을 받아 둔 사람에게서 되찾을 수는 없어요.';
  return '넓히면 더 많은 사람이 공고와 결과를 볼 수 있어요.';
}

/**
 * 좁힌 선거의 검증 화면에서 알리는 말: 공개 기록을 누구에게 안내하는지와, 바깥 사람이 확인하려면 무엇이 필요한지.
 * 누구나 보는 선거면 null.
 */
export function boardRecordNote(v: ElectionVisibility): string | null {
  if (v === 'PUBLIC') return null;
  const who = v === 'MEMBERS' ? '로그인한 사용자' : '선거인과 관리자';
  return `이 선거의 공고와 결과는 ${who}에게만 공개돼요. 그 밖의 사람이 결과를 확인하게 하려면 게시판 기록 파일을 받아서 건네주세요.`;
}

/** 결과를 공표하면 누가 보게 되는지 */
export function publishAudience(v: ElectionVisibility): string {
  if (v === 'PUBLIC') return '누구나';
  return v === 'MEMBERS' ? '로그인한 사용자가' : '선거인과 관리자가';
}

/**
 * 투표율 페이지의 링크를 받은 사람이 열 수 있는지. 선거의 공개 범위와 투표율 페이지의 공개 범위 가운데 좁은 쪽을 따른다.
 * 누구나 열 수 있으면 null.
 */
export function shareNote(
  visibility: ElectionVisibility,
  turnoutVisibility: TurnoutVisibility | undefined,
  openElectorate = false,
): string | null {
  if (turnoutVisibility === 'ELECTORATE' || visibility === 'ELECTORATE')
    return openElectorate
      ? '로그인한 사용자만 열 수 있는 페이지예요. 링크를 받은 사람도 로그인해야 볼 수 있어요.'
      : '선거인만 열 수 있는 페이지예요. 링크를 받아도 선거인이 아니면 볼 수 없어요.';
  if (visibility === 'MEMBERS')
    return '로그인한 사용자만 열 수 있는 페이지예요. 링크를 받은 사람도 로그인해야 볼 수 있어요.';
  return null;
}

/**
 * 서버가 선거를 보여 주지 않을 때 화면이 할 말.
 * - login: 로그인하면 볼 수 있다(401). 로그인하고 돌아오게 한다.
 * - hidden: 없는 선거이거나 선거인에게만 공개된 선거다(404). 서버가 둘을 가르지 않으므로 화면도 가르지 않고, 제목도 모른다.
 * 그 밖의 오류는 null 이다.
 */
export type AccessDenial = {
  kind: 'login' | 'hidden';
  title: string;
  description: string;
};

export function accessDenial(error: unknown, signedIn: boolean): AccessDenial | null {
  if (isHttpError(error, 401))
    return {
      kind: 'login',
      title: '로그인이 필요해요',
      description: '로그인한 사용자에게만 공개된 선거예요. 로그인하면 이 화면으로 돌아와요.',
    };
  if (!isHttpError(error, 404)) return null;
  return signedIn
    ? {
        kind: 'hidden',
        title: '선거를 찾을 수 없어요',
        description:
          '주소가 맞다면 이 선거는 선거인에게만 공개돼요. 선거인인데 이 화면이 보이면 선거를 여는 단체에 알려 주세요.',
      }
    : {
        kind: 'login',
        title: '선거를 찾을 수 없어요',
        description:
          '주소가 맞다면 이 선거는 선거인에게만 공개돼요. 선거인이라면 로그인하고 다시 확인해 주세요.',
      };
}
