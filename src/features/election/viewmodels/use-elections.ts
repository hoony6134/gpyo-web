import { useMemo } from 'react';

import { useQueries, useQuery } from '@tanstack/react-query';

import { isHttpError } from '@/common/lib';
import {
  type ElectionDetail,
  type ElectionInfo,
  type ElectionJson,
  type ElectionSummary,
  type Turnout,
  canonicalJson,
  sealElection,
} from '@/features/election/models';

import { elections, pins } from './clients';
import { phaseOf } from './election-view';

const noRetryOn4xx = (count: number, e: unknown) =>
  !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2;

export function useElections() {
  return useQuery({ queryKey: ['elections'], queryFn: elections.list, retry: noRetryOn4xx });
}

/**
 * 기명투표는 투표함도 암호화도 쓰지 않아서 서버가 선거 정의(ElectionJson)를 주지 않는다.
 * 화면이 같은 모양으로 다룰 수 있게 문항과 선택지만 채운 정의를 만든다. 키는 비어 있고 쓰이지 않는다.
 */
export function openElectionOf(info: ElectionInfo): ElectionJson | null {
  if (info.ballotType !== 'OPEN' || info.status === 'DRAFT' || !info.contests?.length) return null;
  return {
    id: info.id,
    title: info.title,
    contests: info.contests.map((c) => ({
      title: c.title,
      options: c.options.map((o) => o.label),
    })),
    issuerKey: { n: '', e: '' },
    trustees: [],
    allowRevote: info.rules?.revote === true,
  };
}

/** 확정된 선거의 정보. 유권자 화면에서 쓴다. 초안이면 오류로 다룬다. */
export function useElection(id: string, enabled = true) {
  return useQuery({
    queryKey: ['election', id],
    queryFn: async (): Promise<ElectionDetail> => {
      const info = await elections.get(id);
      const election = info.election ?? openElectionOf(info);
      if (!election) throw new Error('아직 확정되지 않은 선거예요.');
      return { ...info, election };
    },
    retry: noRetryOn4xx,
    enabled,
  });
}

/**
 * 선거 공개키와 선거 지문. 서버가 따로 준 글자가 아니라, 표를 잠그는 데 쓰는 선거 정의에서 이 기기가 계산한다.
 * 키 방식과 상관없이 유권자와 개표 위원에게 보여 주고, problem 이 있으면 투표와 복호화를 막는다.
 * 기명투표(암호화하지 않는다)와 확정 전의 선거에는 없다.
 */
export function useElectionSeal(
  info: Pick<ElectionInfo, 'id' | 'election' | 'publicKey' | 'ballotType'> | undefined,
) {
  const election = info && info.ballotType !== 'OPEN' ? info.election : null;
  const text = useMemo(() => (election ? canonicalJson(election) : null), [election]);
  return useQuery({
    queryKey: ['seal', info?.id, info?.publicKey ?? null, text],
    queryFn: () => sealElection(election!, info?.publicKey, pins),
    enabled: !!election,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}

/** 초안까지 포함한 선거 정보와 내 자격(선거인·개표 위원·권한). 관리·개표 위원 화면에서 쓴다. */
export function useElectionInfo(id: string, enabled = true) {
  return useQuery({
    queryKey: ['election', id, 'info'],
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
  // 선거인이 아니면 홈에 카드가 없고, 투표권자 전용 페이지라면 403 만 돌아온다. 묻지 않는다.
  const open = (list ?? []).filter((e) => phaseOf(e.status) === 'open' && e.eligible);
  const results = useQueries({ queries: open.map((e) => turnoutQuery(e.id)) });
  const map = new Map<string, Turnout>();
  open.forEach((e, i) => {
    const d = results[i]?.data;
    if (d?.state === 'ok') map.set(e.id, d.turnout);
  });
  return map;
}

/** 명부 없는 선거의 참여 수(참여, 무효 처리, 유효 참여)와 문항별 영향 */
export function useParticipantSummary(id: string, enabled = true) {
  return useQuery({
    queryKey: ['participant-summary', id],
    queryFn: () => elections.participantSummary(id),
    retry: noRetryOn4xx,
    enabled,
  });
}

export function useResult(id: string, enabled = true) {
  return useQuery({
    queryKey: ['result', id],
    queryFn: () => elections.result(id),
    retry: noRetryOn4xx,
    enabled,
  });
}
