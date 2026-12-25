// 수동 승인(이의신청 심사). gpyo-docs/API.md "이의신청과 수동 승인".
import { type ApiClient } from '@/common/lib';

export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** 심사함의 한 줄 */
export type ReviewItem = {
  id: string;
  kind: string;
  reason: string;
  status: ReviewStatus;
  createdAt: string;
  decidedAt: string | null;
  note: string | null;
  electionId: string;
  electionTitle: string;
  electionStatus: string;
  closesAt: string;
  applicant: { name: string; studentId: string | null; email: string };
  /** 내가 낸 신청. 스스로 처리할 수 없다 */
  mine: boolean;
  /** 지금 승인할 수 있는지 */
  approvable: boolean;
  decidedBy: string | null;
};

export type ReviewDecision = { id: string; status: ReviewStatus; electorate?: number };

export const REVIEW_NOTE_MAX = 500;

const enc = encodeURIComponent;

export const reviewApi = (api: ApiClient) => ({
  /** 내가 심사할 수 있는 모든 선거의 신청: 대기 중인 것 전부와 최근에 처리한 것 */
  inbox: () => api.get<ReviewItem[]>('/eligibility-requests'),
  approve: (electionId: string, id: string, note: string) =>
    api.post<ReviewDecision>(
      `/elections/${enc(electionId)}/eligibility-requests/${enc(id)}/approve`,
      note ? { note } : {},
    ),
  reject: (electionId: string, id: string, note: string) =>
    api.post<ReviewDecision>(
      `/elections/${enc(electionId)}/eligibility-requests/${enc(id)}/reject`,
      { note },
    ),
});
