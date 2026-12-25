import { safeMaterials } from '@/common/utils';
import {
  type ElectionDetail,
  type ElectionStatus,
  type Material,
  type Turnout,
  isRankedContest,
} from '@/features/election/models';

export type Phase = 'upcoming' | 'open' | 'counting' | 'published';

export function phaseOf(status: ElectionStatus): Phase {
  switch (status) {
    case 'OPEN':
    case 'EXTENDED':
      return 'open';
    case 'PUBLISHED':
    case 'CONFIRMED':
      return 'published';
    case 'DRAFT':
    case 'ROSTER_REVIEW':
    case 'FROZEN':
      return 'upcoming';
    default:
      return 'counting';
  }
}

export type StatusBadge = {
  label: string;
  tone: 'accent' | 'positive' | 'warning' | 'neutral';
};

const badges: Record<ElectionStatus, StatusBadge> = {
  DRAFT: { label: '초안', tone: 'neutral' },
  ROSTER_REVIEW: { label: '명부 열람', tone: 'neutral' },
  FROZEN: { label: '예정', tone: 'neutral' },
  OPEN: { label: '진행 중', tone: 'accent' },
  EXTENDED: { label: '연장 투표 중', tone: 'accent' },
  CLOSED: { label: '마감', tone: 'neutral' },
  EXTENSION_PENDING: { label: '기준 미달', tone: 'warning' },
  TALLY_READY: { label: '개표 중', tone: 'neutral' },
  TALLY_HELD: { label: '개표 보류', tone: 'warning' },
  TALLIED: { label: '개표 완료', tone: 'neutral' },
  PUBLISHED: { label: '결과 공표', tone: 'positive' },
  CONFIRMED: { label: '확정', tone: 'positive' },
};

export const statusBadge = (status: ElectionStatus): StatusBadge =>
  badges[status] ?? { label: status, tone: 'neutral' };

/** 개표 기준(%) — 꺼져 있으면 null */
export const quorumPctOf = (
  rules: { quorum?: { enabled?: boolean; turnoutPct?: number } } | undefined,
): number | null =>
  rules?.quorum?.enabled && typeof rules.quorum.turnoutPct === 'number'
    ? rules.quorum.turnoutPct
    : null;

export const isAbstain = (option: string) => option.trim() === '기권';

/**
 * 문항 k 의 선택지 o 에 붙은 참고 자료. 선택지 이름이 선거 정의와 같을 때만, 규칙에 맞는 링크만 돌려준다.
 */
export function materialsOf(
  detail: Pick<ElectionDetail, 'election' | 'contests'>,
  k: number,
  o: number,
): Material[] {
  const option = detail.contests?.[k]?.options?.[o];
  if (!option || option.label !== detail.election.contests[k]?.options[o]) return [];
  return safeMaterials(option.materials);
}

/** "비밀투표 · 1명 선택". 문항 유형은 선거 정의와 서버가 준 문항 목록에서 읽는다. */
export function methodLabel(detail: Pick<ElectionDetail, 'election' | 'contests'>): string {
  const contests = detail.election.contests;
  const kind =
    contests.length > 1
      ? `${contests.length}개 문항`
      : isRankedContest(contests[0])
        ? '순위 선택'
        : detail.contests?.[0]?.type === 'YES_NO'
          ? '찬반'
          : '1명 선택';
  return `비밀투표 · ${kind}`;
}

/** 기준까지 몇 명 남았는지. 인원수가 없으면(소규모 선거) null */
export function votersToQuorum(t: Turnout): number | null {
  if (t.quorumPct === null || t.quorumMet || t.electorate === undefined || t.voted === undefined)
    return null;
  return Math.max(0, Math.ceil((t.electorate * t.quorumPct) / 100) - t.voted);
}

/** 공표된 결과의 한 줄 제목. `outcome` 의 모양은 규약에 정해져 있지 않아 문자열만 믿는다. */
export function outcomeHeadline(outcome: unknown): string | null {
  if (typeof outcome === 'string' && outcome.trim()) return outcome;
  if (outcome && typeof outcome === 'object') {
    const o = outcome as { text?: unknown; summary?: unknown; headline?: unknown };
    for (const v of [o.headline, o.summary, o.text])
      if (typeof v === 'string' && v.trim()) return v;
  }
  return null;
}

/**
 * 공표된 결과에서 순위 선택 문항 k 의 동률을 푼 탈락 순서(선거관리 기구의 결정)를 꺼낸다.
 * 단계별 결과는 서버 값을 쓰지 않고 표 수에서 다시 계산하므로, 서버에서 받아 쓰는 것은 이 순서뿐이다.
 */
export function rankedOrderOf(outcome: unknown, k: number): number[] | null {
  const contests = (outcome as { contests?: unknown } | null)?.contests;
  if (!Array.isArray(contests)) return null;
  const order = (contests[k] as { ranked?: { order?: unknown } } | undefined)?.ranked?.order;
  return Array.isArray(order) && order.every((o) => Number.isInteger(o))
    ? (order as number[])
    : null;
}
