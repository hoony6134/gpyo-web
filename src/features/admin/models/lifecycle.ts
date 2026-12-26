// 선거 진행(연장·조기 종료·취소·종결·무효 처리), 다자 승인, 선거별 권한, 개표 결과.
// gpyo-docs/API.md "선거 진행과 다자 승인", gpyo-api 의 src/actions 와 src/elections.
import { type ApiClient } from '@/common/lib';

import { type ReviewItem } from './requests';
import { type GrantItem, type UserRef } from './types';

/** 다자 승인을 걸 수 있는 행위 */
export const APPROVAL_KINDS = [
  'FREEZE',
  'MANUAL_APPROVAL',
  'ROSTER_CHANGE_AFTER_FREEZE',
  'EXTEND',
  'EARLY_CLOSE',
  'CANCEL',
  'CLOSE_UNOPENED',
  'FORCE_TALLY',
  'INVALIDATE',
  'EXPORT_VOTER_LIST',
] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];
export const MAX_APPROVERS = 5;

/** 행위별 승인자 수(1 = 혼자 처리)와 발의자를 승인자 수에 넣을지 */
export type ApprovalRules = Partial<Record<ApprovalKind, number>> & { countProposer?: boolean };

/** 승인을 거치는 선거 진행 행위. 수동 승인(MANUAL_APPROVAL)은 이의신청 쪽에서 다룬다. */
export type ActionKind = Exclude<ApprovalKind, 'MANUAL_APPROVAL'>;
export type ActionStatus = 'PENDING' | 'EXECUTED' | 'REJECTED' | 'EXPIRED' | 'WITHDRAWN';

export type ActionApproval = {
  approverId: string;
  approverName: string;
  approve: boolean;
  note: string;
  at: string;
};

/** 다른 사람의 승인을 기다리는(또는 끝난) 요청 */
export type PendingAction = {
  id: string;
  electionId: string;
  electionTitle: string;
  kind: ActionKind;
  status: ActionStatus;
  reason: string;
  /** 연장이면 새 종료 시각 */
  closesAt: string | null;
  /** 명부를 바꾸는 요청이면 그 내용 */
  change?: ActionChange | null;
  proposerId: string;
  proposerName: string;
  /** 발의자 말고 필요한 승인 수 */
  requiredApprovals: number;
  approvalCount: number;
  approvals: ActionApproval[];
  createdAt: string;
  expiresAt: string | null;
  executedAt: string | null;
  /** 내가 발의한 것. 스스로 승인할 수 없다 */
  mine: boolean;
  /** 지금 내가 승인하거나 반려할 수 있는지 */
  canDecide: boolean;
};

export type VoterRow = { studentId: string; name: string; category: string | null };

/** 투표 시작 전에 선거인 명부에 할 수 있는 일 */
export type ElectorateOp = 'ADD' | 'UPDATE' | 'REMOVE' | 'RETAKE' | 'CLEAR';

/**
 * 승인하는 사람이 보는 명부 변경 내용. EXCLUDE 는 확정 뒤 선거인 제외,
 * MARK_INVALID 와 MARK_VALID 는 명부 없는 선거의 참여자 무효 처리와 되돌리기다.
 */
export type ActionChange = {
  op: ElectorateOp | 'EXCLUDE' | 'MARK_INVALID' | 'MARK_VALID';
  /** 무효 처리나 되돌리기의 대상 수 */
  count?: number;
  studentId: string | null;
  name: string | null;
  category: string | null;
  was: { name: string; category: string | null } | null;
  rosterLabel: string | null;
  categoryFilter: string | null;
};

/** 행위의 응답. action 이 null 이면 바로 실행된 것이고, 있으면 승인을 기다리는 중이다. */
export type ActionResponse = {
  id: string;
  status: string;
  action: PendingAction | null;
  closesAt?: string;
  /** 명부 수정이 실행됐으면 바뀐 뒤의 선거인 수 */
  electorate?: number;
  /** 참여자 무효 처리가 실행됐으면 바뀐 사람 수와 바뀐 뒤의 수 */
  changed?: number;
  invalid?: number;
  valid?: number;
};

/** 선거인 명부 수정 요청. 확정한 선거에서는 사유가 꼭 있어야 한다. */
export type ElectorateChangeInput = { reason?: string } & (
  | { op: 'ADD'; studentId: string; name: string; category?: string }
  | { op: 'UPDATE'; entryId: string; name: string; category?: string }
  | { op: 'REMOVE'; entryId: string }
  | { op: 'RETAKE'; groupVersionId?: string; categoryFilter?: string }
  | { op: 'CLEAR'; title: string }
);

export type ElectorateRow = VoterRow & {
  id: string;
  source: 'UPLOAD' | 'MANUAL' | 'APPROVAL';
  excluded: boolean;
};

export type ElectorateList = {
  status: string;
  /** 명부 스냅숏이 있는지. 초안은 확정할 때 명단에서 뜨므로 없을 수 있다 */
  snapshot: boolean;
  electorate: number;
  total: number;
  offset: number;
  limit: number;
  editable: boolean;
  lockedReason: 'OPENED' | 'TOKENS_ISSUED' | 'OPEN_ELECTORATE' | null;
  /** 고칠 때 발의자 말고 필요한 승인 수 */
  requiredApprovals: number;
  groupVersionId: string | null;
  categoryFilter: string | null;
  rosterHash: string | null;
  rows: ElectorateRow[];
};

export type ParticipationFilter = 'all' | 'pending' | 'done';
export type ParticipationRow = VoterRow & { done: boolean; excluded: boolean };
/** 비밀투표는 투표권 발급만 알 수 있고(TOKEN_ISSUED), 기명투표는 표를 낸 사실을 안다(BALLOT_CAST) */
export type ParticipationBasis = 'TOKEN_ISSUED' | 'BALLOT_CAST';
export type ParticipationPage = {
  basis: ParticipationBasis;
  counts: { electorate: number; done: number; pending: number };
  filter: ParticipationFilter;
  total: number;
  offset: number;
  limit: number;
  /** 승인받아 보는 중이면 열람이 끝나는 시각 */
  accessUntil: string | null;
  rows: ParticipationRow[];
};
export type ParticipationExport = {
  basis: ParticipationBasis;
  filter: ParticipationFilter;
  rows: ParticipationRow[];
};

export type ListQuery = { q?: string; offset?: number; limit?: number };

// ── 명부 없는 선거의 참여자 ──

export type ParticipantFilter = 'all' | 'valid' | 'invalid';
export type ParticipantRow = {
  /** 참여 기록의 id. 무효 처리를 요청할 때 쓴다 */
  id: string;
  studentId: string;
  name: string;
  invalid: boolean;
  invalidReason: string | null;
  invalidAt: string | null;
};
export type ParticipantCounts = {
  /** 전체 학생 수 */
  total: number;
  participants: number;
  invalid: number;
  valid: number;
};
/** GET /elections/:id/participants */
export type ParticipantPage = {
  status: string;
  basis: ParticipationBasis;
  counts: ParticipantCounts;
  filter: ParticipantFilter;
  total: number;
  offset: number;
  limit: number;
  accessUntil: string | null;
  /** 지금 무효 처리를 할 수 있는지와, 못 한다면 그 이유의 코드 */
  canMark: boolean;
  markBlockedBy: string | null;
  /** 무효 처리에 발의자 말고 필요한 승인 수 */
  requiredApprovals: number;
  rows: ParticipantRow[];
};
/** POST /elections/:id/participants/compare: 고른 명단에 없는 참여자 */
export type ParticipantCompare = {
  groupVersionId: string;
  rosterLabel: string;
  categoryFilter: string | null;
  rosterMembers: number;
  participants: number;
  matched: number;
  missing: number;
  /** 명단에 없는 사람 가운데 이미 무효 처리한 수 */
  alreadyInvalid: number;
  /** 너무 많아서 앞부분만 돌려줬는지 */
  truncated: boolean;
  rows: Pick<ParticipantRow, 'id' | 'studentId' | 'name' | 'invalid'>[];
};
export type MarkParticipantsInput = {
  entryIds: string[];
  invalid: boolean;
  reason?: string;
  /** 명단과 대조해서 고른 것이면 그 명단 버전 */
  groupVersionId?: string;
};

/** 실행을 요청할 행위와 그 입력 */
export type ActionInput =
  | { kind: 'FREEZE' | 'EARLY_CLOSE'; reason?: string }
  | { kind: 'EXTEND'; reason: string; closesAt: string }
  | {
      kind: 'CANCEL' | 'CLOSE_UNOPENED' | 'FORCE_TALLY' | 'INVALIDATE' | 'EXPORT_VOTER_LIST';
      reason: string;
    }
  | { kind: 'ROSTER_CHANGE_AFTER_FREEZE'; reason: string; studentId: string };

const actionPath: Record<ActionKind, string> = {
  FREEZE: 'freeze',
  EARLY_CLOSE: 'close',
  EXTEND: 'extend',
  CANCEL: 'cancel',
  CLOSE_UNOPENED: 'close-unopened',
  FORCE_TALLY: 'tally/force',
  INVALIDATE: 'invalidate',
  EXPORT_VOTER_LIST: 'voter-list',
  ROSTER_CHANGE_AFTER_FREEZE: 'electorate/exclude',
};

/** 기명투표에서 한 사람이 낸 표 */
export type OpenBallotRow = VoterRow & {
  choices: number[];
  /** 확정 뒤 제외된 선거인의 표. 집계에서 뺐다 */
  excluded: boolean;
};
export type OpenBallotList = {
  contests: { title: string; type: string; options: { label: string }[] }[];
  ballots: OpenBallotRow[];
};

/** 선거 하나에 걸어 줄 수 있는 역할 */
export const ELECTION_ROLES = [
  'ELECTION_ADMIN',
  'ELIGIBILITY_REVIEWER',
  'OBSERVER',
  'AUDITOR',
] as const;
export type ElectionRole = (typeof ELECTION_ROLES)[number];

const enc = encodeURIComponent;
const queryOf = (params: Record<string, string | number | undefined>) => {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${enc(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

export const lifecycleApi = (api: ApiClient) => ({
  run: (id: string, input: ActionInput) => {
    const { kind, ...body } = input;
    return api.post<ActionResponse>(`/elections/${enc(id)}/${actionPath[kind]}`, body);
  },

  // ── 선거인 명부 ──
  electorate: (id: string, query: ListQuery = {}) =>
    api.get<ElectorateList>(`/elections/${enc(id)}/electorate${queryOf(query)}`),
  /** 투표 시작 전 명부 수정. 확정한 선거에서는 승인 규칙을 따른다. */
  changeElectorate: (id: string, input: ElectorateChangeInput) =>
    api.post<ActionResponse>(`/elections/${enc(id)}/electorate`, input),

  // ── 참여 현황 ──
  /** 선거인마다 투표권을 받았는지. 볼 때마다 감사 기록에 남는다. */
  participation: (id: string, query: ListQuery & { filter?: ParticipationFilter } = {}) =>
    api.get<ParticipationPage>(`/elections/${enc(id)}/participation${queryOf(query)}`),
  exportParticipation: (id: string, filter: ParticipationFilter) =>
    api.post<ParticipationExport>(`/elections/${enc(id)}/participation/export`, { filter }),

  // ── 명부 없는 선거의 참여자 ──
  /** 참여자 목록. 볼 때마다 감사 기록에 남는다. */
  participants: (id: string, query: ListQuery & { filter?: ParticipantFilter } = {}) =>
    api.get<ParticipantPage>(`/elections/${enc(id)}/participants${queryOf(query)}`),
  /** 고른 명단에 없는 참여자를 돌려준다. 아무것도 바꾸지 않는다. */
  compareParticipants: (id: string, input: { groupVersionId: string; categoryFilter?: string }) =>
    api.post<ParticipantCompare>(`/elections/${enc(id)}/participants/compare`, input),
  /** 무효 처리와 되돌리기. 승인 규칙을 따른다. */
  markParticipants: (id: string, input: MarkParticipantsInput) =>
    api.post<ActionResponse>(`/elections/${enc(id)}/participants/mark`, input),

  /** 이 선거의 승인 요청: 대기 중인 것 전부와 최근에 끝난 것 */
  actions: (id: string) => api.get<PendingAction[]>(`/elections/${enc(id)}/actions`),
  /** 내가 승인할 수 있는 모든 선거의 요청과 내가 발의한 요청 */
  inbox: () => api.get<PendingAction[]>('/pending-actions'),
  approve: (id: string, actionId: string, note: string) =>
    api.post<ActionResponse>(
      `/elections/${enc(id)}/actions/${enc(actionId)}/approve`,
      note ? { note } : {},
    ),
  reject: (id: string, actionId: string, note: string) =>
    api.post<ActionResponse>(`/elections/${enc(id)}/actions/${enc(actionId)}/reject`, { note }),
  withdraw: (id: string, actionId: string) =>
    api.post<ActionResponse>(`/elections/${enc(id)}/actions/${enc(actionId)}/withdraw`),

  /** 이 선거에 들어온 이의신청 */
  requests: (id: string) => api.get<ReviewItem[]>(`/elections/${enc(id)}/eligibility-requests`),

  /** 기명투표의 표. 개표한 뒤에만 열리고, 볼 때마다 감사 기록에 남는다. */
  openBallots: (id: string) => api.get<OpenBallotList>(`/elections/${enc(id)}/open-ballots`),

  // ── 선거 하나에 건 권한 ──
  grants: (id: string) =>
    api.get<GrantItem[]>(`/grants?resourceType=ELECTION&resourceId=${enc(id)}`),
  give: (id: string, input: { userId: string; role: ElectionRole; expiresAt?: string }) =>
    api.post<GrantItem>('/grants', { ...input, resourceType: 'ELECTION', resourceId: id }),
  revoke: (grantId: string) => api.delete<null>(`/grants/${enc(grantId)}`),
  findByStudentId: (studentId: string) => api.get<UserRef[]>(`/users?studentId=${enc(studentId)}`),
  findByEmail: (email: string) => api.get<UserRef[]>(`/users?email=${enc(email)}`),
});

export type LifecycleApi = ReturnType<typeof lifecycleApi>;
