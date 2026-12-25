import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, isHttpError } from '@/common/lib';
import { REVIEW_NOTE_MAX, type ReviewItem, reviewApi } from '@/features/admin/models';

export { type ReviewItem } from '@/features/admin/models';

const client = reviewApi(api);

export const NOTE_MAX = REVIEW_NOTE_MAX;

const kindLabels: Record<string, string> = {
  NOT_ON_ROSTER: '명부 누락',
  WRONG_CATEGORY: '소속 불일치',
  REISSUE_TOKEN: '투표권 재발급',
  OTHER: '기타',
};
export const requestKindLabel = (kind: string) => kindLabels[kind] ?? kind;

export type ReviewGroup = {
  electionId: string;
  title: string;
  status: string;
  closesAt: string;
  pending: ReviewItem[];
  decided: ReviewItem[];
};

/** 선거별로 묶는다. 대기 중인 신청이 있는 선거가 먼저, 그 안에서는 서버가 준 순서 그대로. */
export function groupByElection(items: ReviewItem[]): ReviewGroup[] {
  const groups = new Map<string, ReviewGroup>();
  for (const item of items) {
    let g = groups.get(item.electionId);
    if (!g) {
      g = {
        electionId: item.electionId,
        title: item.electionTitle,
        status: item.electionStatus,
        closesAt: item.closesAt,
        pending: [],
        decided: [],
      };
      groups.set(item.electionId, g);
    }
    (item.status === 'PENDING' ? g.pending : g.decided).push(item);
  }
  return [...groups.values()].sort(
    (a, b) => Number(b.pending.length > 0) - Number(a.pending.length > 0),
  );
}

export function useReviewInbox() {
  return useQuery({
    queryKey: ['eligibility-inbox'],
    queryFn: client.inbox,
    retry: (count, e) => !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2,
    refetchInterval: 60_000,
  });
}

export type ReviewInput = { item: ReviewItem; approve: boolean; note: string };

/** 승인 또는 반려. 끝나면(실패해도) 심사함과 그 선거의 진행 현황을 새로 받는다. */
export function useReviewDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ item, approve, note }: ReviewInput) => {
      const text = note.trim();
      if (!approve && !text) throw new Error('반려하는 이유를 적어 주세요.');
      return approve
        ? client.approve(item.electionId, item.id, text)
        : client.reject(item.electionId, item.id, text);
    },
    onSettled: (_data, _error, { item }) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['eligibility-inbox'] }),
        qc.invalidateQueries({ queryKey: ['election-requests', item.electionId] }),
        qc.invalidateQueries({ queryKey: ['admin-status', item.electionId] }),
      ]),
  });
}
