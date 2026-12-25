import { useQueries, useQuery } from '@tanstack/react-query';

import { isHttpError } from '@/common/lib';
import { type ElectionSummary, type Turnout } from '@/features/election/models';

import { elections } from './clients';
import { phaseOf } from './election-view';

const noRetryOn4xx = (count: number, e: unknown) =>
  !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2;

export function useElections() {
  return useQuery({ queryKey: ['elections'], queryFn: elections.list, retry: noRetryOn4xx });
}

export function useElection(id: string, enabled = true) {
  return useQuery({
    queryKey: ['election', id],
    queryFn: () => elections.get(id),
    retry: noRetryOn4xx,
    enabled,
  });
}

/** 투표율 페이지를 볼 수 있는지까지 함께 알려 준다. */
export type TurnoutAccess =
  | { state: 'ok'; turnout: Turnout }
  | { state: 'none' } // 404: 만들지 않은 페이지
  | { state: 'forbidden' }; // 401·403: 투표권자만 볼 수 있는 페이지

async function fetchTurnout(id: string): Promise<TurnoutAccess> {
  try {
    return { state: 'ok', turnout: await elections.turnout(id) };
  } catch (e) {
    if (isHttpError(e, 404)) return { state: 'none' };
    if (isHttpError(e, 403) || isHttpError(e, 401)) return { state: 'forbidden' };
    throw e;
  }
}

const turnoutQuery = (id: string, refreshMin?: number) => ({
  queryKey: ['turnout', id],
  queryFn: () => fetchTurnout(id),
  retry: noRetryOn4xx,
  // 서버 값은 turnoutRefreshMin 주기로만 바뀐다. 그보다 자주 묻지 않는다.
  refetchInterval: Math.max(1, refreshMin ?? 10) * 60_000,
  staleTime: 60_000,
});

export function useTurnout(id: string, opts: { enabled?: boolean; refreshMin?: number } = {}) {
  return useQuery({ ...turnoutQuery(id, opts.refreshMin), enabled: opts.enabled ?? true });
}

/** 홈 화면: 진행 중인 선거들의 투표율을 한꺼번에 */
export function useTurnouts(list: ElectionSummary[] | undefined) {
  const open = (list ?? []).filter((e) => phaseOf(e.status) === 'open');
  const results = useQueries({ queries: open.map((e) => turnoutQuery(e.id)) });
  const map = new Map<string, Turnout>();
  open.forEach((e, i) => {
    const d = results[i]?.data;
    if (d?.state === 'ok') map.set(e.id, d.turnout);
  });
  return map;
}

export function useResult(id: string, enabled = true) {
  return useQuery({
    queryKey: ['result', id],
    queryFn: () => elections.result(id),
    retry: noRetryOn4xx,
    enabled,
  });
}
