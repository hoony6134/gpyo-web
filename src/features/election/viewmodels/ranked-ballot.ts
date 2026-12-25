import { josa } from '@/common/utils';
import { type Choice } from '@/features/election/models';

// 순위 선택 문항에서 유권자가 고르는 중인 값.
// 1순위와 2순위를 따로 고른다. 2순위는 비워 둘 수 있지만, 비워 두겠다는 것도 직접 골라야 한다.

export type RankedPick = {
  /** 후보 번호, 'blank'(기권: 아무 순위도 적지 않음), 아직 고르지 않았으면 null */
  first: number | 'blank' | null;
  /** 후보 번호, 'none'(2순위를 비워 둠), 아직 고르지 않았으면 null */
  second: number | 'none' | null;
};

export const emptyPick: RankedPick = { first: null, second: null };

/** 1순위를 고른다. 2순위로 골라 둔 후보를 1순위로 올리면 2순위는 다시 골라야 한다. */
export function pickFirst(pick: RankedPick, first: number | 'blank'): RankedPick {
  if (first === 'blank') return { first, second: null };
  return { first, second: pick.second === first ? null : pick.second };
}

/** 2순위를 고른다. 1순위를 아직 고르지 않았거나 1순위와 같은 후보면 바뀌지 않는다. */
export function pickSecond(pick: RankedPick, second: number | 'none'): RankedPick {
  if (pick.first === null || pick.first === 'blank' || second === pick.first) return pick;
  return { ...pick, second };
}

/** 2순위로 고를 수 없는 후보인지 (1순위로 고른 후보) */
export const takenAsFirst = (pick: RankedPick, option: number) => pick.first === option;

/** 다음으로 넘어갈 수 있는지: 기권을 골랐거나, 1순위와 2순위(비워 두기 포함)를 모두 정했다 */
export const pickComplete = (pick: RankedPick) =>
  pick.first === 'blank' || (pick.first !== null && pick.second !== null);

/** 표에 담을 순위. 다 고르지 않았으면 null */
export function pickToRanking(pick: RankedPick): number[] | null {
  if (!pickComplete(pick)) return null;
  if (pick.first === 'blank' || pick.first === null) return [];
  return typeof pick.second === 'number' ? [pick.first, pick.second] : [pick.first];
}

/** 골라 둔 순위(되돌아왔을 때)를 고르는 중인 값으로 */
export function rankingToPick(choice: Choice | null | undefined, allowBlank: boolean): RankedPick {
  if (!Array.isArray(choice)) return emptyPick;
  const [first, second] = choice;
  if (first === undefined) return allowBlank ? { first: 'blank', second: null } : emptyPick;
  return { first, second: second ?? 'none' };
}

/** 화면 읽기 프로그램에 알려 줄 지금 선택 */
export function pickAnnouncement(pick: RankedPick, options: string[]): string {
  if (pick.first === null) return '아직 1순위를 고르지 않았어요.';
  if (pick.first === 'blank') return '기권을 골랐어요.';
  const first = options[pick.first] ?? '';
  if (pick.second === null) return `1순위는 ${josa(first, '이에요', '예요')}. 2순위를 골라 주세요.`;
  if (pick.second === 'none') return `1순위는 ${first}, 2순위는 비워 뒀어요.`;
  return `1순위는 ${first}, 2순위는 ${josa(options[pick.second] ?? '', '이에요', '예요')}.`;
}
