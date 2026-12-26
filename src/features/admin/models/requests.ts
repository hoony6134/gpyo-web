// 수동 승인(이의신청 심사). gpyo-docs/API.md "이의신청과 수동 승인".
import { type ApiClient } from '@/common/lib';

/** CLOSED: 심사하기 전에 선거가 취소되거나 끝나서 처리하지 않은 신청. 반려가 아니다 */
export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLOSED';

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
  /** 지금까지 모인 승인 수. 옛 서버는 주지 않는다 */
  approvals?: number;
  /** 명부에 넣는 데 필요한 승인자 수 (선거 설정) */
  requiredApprovals?: number;
  /** 내가 이미 승인했고 다른 심사자를 기다리는 중 */
  approvedByMe?: boolean;
};

/** status 가 PENDING 이면 승인이 더 필요하다 */
export type ReviewDecision = {
  id: string;
  status: ReviewStatus;
  approvals?: number;
  requiredApprovals?: number;
  electorate?: number;
};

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
