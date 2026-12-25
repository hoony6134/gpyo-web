import { type ApiClient } from '@/common/lib';

import {
  type AdminStatus,
  type AuditCheck,
  type AuditPage,
  type CreateElectionInput,
  type CreateGrantInput,
  type ElectionDeleted,
  type ElectionRef,
  type ElectionVisibility,
  type TrusteesResult,
  type GrantItem,
  type GrantScope,
  type Group,
  type GroupDeleteResult,
  type GroupVersion,
  type MembersPage,
  type MyQuota,
  type Org,
  type QuotaRequest,
  type QuotaReviewItem,
  type RosterRow,
  type RosterTemplateId,
  type TallyPreview,
  type TallyProgress,
  type UserRef,
  type VersionResult,
} from './types';

const enc = encodeURIComponent;

/**
 * 올릴 명단: 파일(csv·xls·xlsx), 붙여 넣어 읽은 행, 또는 붙여 넣은 글 그대로(서버가 양식에 맞춰 읽는다).
 * template 을 주지 않으면 서버가 머리글을 보고 양식을 고른다.
 */
export type RosterSource =
  | { file: File; template?: RosterTemplateId }
  | { rows: RosterRow[] }
  | { text: string; template?: RosterTemplateId };

export const adminApi = (api: ApiClient) => ({
  orgs: () => api.get<Org[]>('/orgs'),
  /** 만든 사람이 그 단체의 관리자가 된다. 주소 이름(slug)은 서버가 정한다. */
  createOrg: (name: string) => api.post<Org>('/orgs', { name }),
  /** 시스템 관리자만: "확인된 단체" 표시를 붙이거나 뗀다. */
  verifyOrg: (org: string) => api.post<Org>(`/orgs/${enc(org)}/verify`),
  unverifyOrg: (org: string) => api.delete<Org>(`/orgs/${enc(org)}/verify`),

  renameOrg: (id: string, name: string) => api.patch<Org>(`/orgs/${enc(id)}`, { name }),
  /** 내가 만들 수 있는 단체 수와 가장 최근에 낸 한도 요청 */
  myQuota: () => api.get<MyQuota>('/org-quota-requests/mine'),
  requestQuota: (input: { reason: string; requested: number }) =>
    api.post<QuotaRequest>('/org-quota-requests', input),
  /** 시스템 관리자만: 대기 중인 요청 전부와 최근에 처리한 것 */
  quotaRequests: () => api.get<QuotaReviewItem[]>('/org-quota-requests'),
  approveQuota: (id: string, input: { granted?: number; note?: string }) =>
    api.post<QuotaRequest>(`/org-quota-requests/${enc(id)}/approve`, input),
  rejectQuota: (id: string, note: string) =>
    api.post<QuotaRequest>(`/org-quota-requests/${enc(id)}/reject`, { note }),

  grants: (scope: GrantScope) =>
    api.get<GrantItem[]>(
      `/grants?resourceType=${scope.resourceType}` +
        (scope.resourceId ? `&resourceId=${enc(scope.resourceId)}` : ''),
    ),
  createGrant: (input: CreateGrantInput) => api.post<GrantItem>('/grants', input),
  revokeGrant: (id: string) => api.delete<null>(`/grants/${enc(id)}`),

  /** 최근 것부터. electionId 가 없으면 전체(시스템 범위의 감사 열람 권한이 필요하다). */
  audit: (o: { electionId?: string; before?: string; limit: number }) =>
    api.get<AuditPage>(
      `/audit?order=desc&limit=${o.limit}` +
        (o.electionId ? `&electionId=${enc(o.electionId)}` : '') +
        (o.before ? `&before=${enc(o.before)}` : ''),
    ),
  auditCheck: () => api.get<AuditCheck>('/audit/verify'),
  /** 학번으로 로그인한 적이 있는 사용자를 찾는다. */
  findUsers: (studentId: string) => api.get<UserRef[]>(`/users?studentId=${enc(studentId)}`),

  groups: (org: string) => api.get<Group[]>(`/orgs/${enc(org)}/groups`),
  createGroup: (org: string, name: string) => api.post<Group>(`/orgs/${enc(org)}/groups`, { name }),
  renameGroup: (groupId: string, name: string) =>
    api.patch<Group>(`/groups/${enc(groupId)}`, { name }),
  /** dryRun 이면 지울 수 있는지와 지워질 양만 확인한다. 쓰는 선거가 있으면 409 ROSTER_IN_USE. */
  deleteGroup: (groupId: string, dryRun: boolean) =>
    api.delete<GroupDeleteResult>(`/groups/${enc(groupId)}${dryRun ? '?dryRun=true' : ''}`),
  versions: (groupId: string) => api.get<GroupVersion[]>(`/groups/${enc(groupId)}/versions`),
  /** dryRun 이면 서버가 검증 결과만 돌려주고 저장하지 않는다. */
  uploadVersion: (groupId: string, source: RosterSource, dryRun: boolean) => {
    const path = `/groups/${enc(groupId)}/versions${dryRun ? '?dryRun=true' : ''}`;
    if ('rows' in source) return api.post<VersionResult>(path, { rows: source.rows });
    if ('text' in source)
      return api.post<VersionResult>(path, {
        text: source.text,
        ...(source.template ? { template: source.template } : {}),
      });
    const form = new FormData();
    form.append('file', source.file);
    if (source.template) form.append('template', source.template);
    return api.postForm<VersionResult>(path, form);
  },
  members: (groupId: string, version: number, page = 1, q = '') =>
    api.get<MembersPage>(
      `/groups/${enc(groupId)}/versions/${version}/members?page=${page}&pageSize=100${q ? `&q=${enc(q)}` : ''}`,
    ),

  createElection: (org: string, input: CreateElectionInput) =>
    api.post<ElectionRef>(`/orgs/${enc(org)}/elections`, input),
  /** 단체 없이 만든다. 로그인한 모든 사용자가 참여하는 선거만 된다. */
  createPersonalElection: (input: CreateElectionInput) =>
    api.post<ElectionRef>('/me/elections', input),
  updateElection: (id: string, input: Partial<CreateElectionInput>) =>
    api.patch<ElectionRef>(`/elections/${enc(id)}`, input),
  /** 공개 범위를 바꾼다. 확정한 뒤에도 되고, 결과를 공표했거나 끝난 선거는 넓히는 것만 된다. */
  setVisibility: (id: string, visibility: ElectionVisibility) =>
    api.put<{ id: string; visibility: ElectionVisibility; changed: boolean }>(
      `/elections/${enc(id)}/visibility`,
      { visibility },
    ),
  /** 순서가 위원 번호가 된다. 다시 지정하면 이미 낸 공개키는 지워진다. */
  setTrustees: (id: string, userIds: string[]) =>
    api.put<TrusteesResult>(`/elections/${enc(id)}/trustees`, { userIds }),
  /** 초안 파기. 확정한 뒤에는 409 */
  deleteElection: (id: string) => api.delete<ElectionDeleted>(`/elections/${enc(id)}`),
  submitTrusteeKey: (id: string, pub: { h: string; pok: { c: string; z: string } }) =>
    api.post<ElectionRef>(`/elections/${enc(id)}/trustees/me/key`, pub),
  /** 문턱 방식의 키 절차를 새 이름으로 처음부터 다시 시작한다. 초안에서만 */
  restartKeygen: (id: string) => api.post<ElectionRef>(`/elections/${enc(id)}/keygen/restart`),
  freeze: (id: string) => api.post<ElectionRef>(`/elections/${enc(id)}/freeze`),
  status: (id: string) => api.get<AdminStatus>(`/elections/${enc(id)}/admin`),
  tally: (id: string) => api.post<TallyProgress>(`/elections/${enc(id)}/tally`),
  tallyPreview: (id: string) => api.get<TallyPreview>(`/elections/${enc(id)}/tally`),
  /** 순위 선택 문항의 최저 득표 동률을 선거관리 기구가 정한 탈락 순서로 푼다. 공표 전에만. */
  tieBreak: (id: string, contest: number, order: number[]) =>
    api.post<ElectionRef>(`/elections/${enc(id)}/tally/tie-break`, { contest, order }),
  publish: (id: string) => api.post<ElectionRef>(`/elections/${enc(id)}/publish`),
});

export type AdminApi = ReturnType<typeof adminApi>;
