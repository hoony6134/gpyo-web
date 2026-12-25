import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { isHttpError } from '@/common/lib';
import { type ElectionDetail } from '@/features/election/models';

import { ballotDraft } from './ballot-draft';
import { elections } from './clients';

/** 기명투표에서 내가 낸 표. 투표함이 아니라 서버가 내 이름과 함께 기록해 둔 것이다. */
export function useMyOpenBallot(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['open-ballot', id],
    queryFn: () => elections.myOpenBallot(id),
    enabled,
    retry: (count, e) => !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2,
  });
}

/** 기명투표의 표를 낸다. 투표권도 암호화도 쓰지 않고, 고른 선택지를 그대로 보낸다. */
export function useCastOpenBallot(detail: ElectionDetail | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!detail) throw new Error('선거 정보를 불러오지 못했어요.');
      const { choices } = ballotDraft.get(detail.id);
      if (choices.length !== detail.election.contests.length || choices.some((c) => c === null))
        throw new Error('고른 내용이 없어요. 다시 골라 주세요.');
      const cast = await elections.castOpenBallot(detail.id, choices as number[]);
      ballotDraft.clear(detail.id);
      return cast;
    },
    // 완료 화면이 방금 낸 표를 바로 보여 주도록, 서버가 돌려준 기록을 먼저 넣어 둔다
    onSuccess: (cast) => qc.setQueryData(['open-ballot', detail?.id], cast),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['open-ballot', detail?.id] }),
        qc.invalidateQueries({ queryKey: ['election', detail?.id] }),
        qc.invalidateQueries({ queryKey: ['elections'] }),
        qc.invalidateQueries({ queryKey: ['turnout'] }),
      ]),
  });
}

/**
 * 개표 기준 확인. 개표 기준이 있는 선거는 투표율이 기준을 넘은 것을 서버가 확인해야
 * 투표함이 부분 복호화를 받는다. 개표 위원이나 개표 권한이 있는 관리자가 누른다.
 */
export function useReleaseTally(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => elections.releaseTally(id),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['box-election', id] }),
        qc.invalidateQueries({ queryKey: ['admin-status', id] }),
        qc.invalidateQueries({ queryKey: ['election', id] }),
      ]),
  });
}
