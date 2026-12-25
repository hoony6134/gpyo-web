// 이의신청(명부에 넣어 달라는 신청). gpyo-docs/API.md "이의신청과 수동 승인".
import { type ApiClient } from '@/common/lib';

/** 유권자가 고를 수 있는 신청 유형 */
export type EligibilityRequestKind = 'NOT_ON_ROSTER' | 'WRONG_CATEGORY' | 'OTHER';
/** CLOSED: 심사하기 전에 선거가 취소되거나 끝나서 처리하지 않은 신청 */
export type EligibilityRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLOSED';

export type EligibilityRequest = {
  id: string;
  kind: string;
  reason: string;
  status: EligibilityRequestStatus;
  createdAt: string;
  decidedAt: string | null;
  /** 심사자가 남긴 사유 */
  note: string | null;
};

/** GET /elections/:id/eligibility-requests/me */
export type EligibilityState = {
  electionTitle: string | null;
  status: string;
  eligible: boolean;
  canRequest: boolean;
  /** 지금 새로 신청할 수 없는 이유의 코드 */
  blockedBy: string | null;
  /** 신청과 승인의 마감 = 투표 종료 시각 */
  deadline: string;
  request: EligibilityRequest | null;
};

export const REASON_MAX = 500;

const enc = encodeURIComponent;

export const eligibilityApi = (api: ApiClient) => ({
  mine: (id: string) => api.get<EligibilityState>(`/elections/${enc(id)}/eligibility-requests/me`),
  file: (id: string, input: { reason: string; kind: EligibilityRequestKind }) =>
    api.post<EligibilityRequest>(`/elections/${enc(id)}/eligibility-requests`, input),
});
