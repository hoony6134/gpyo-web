import { type ApiClient } from '@/common/lib';

import {
  type AdminStatus,
  type CreateElectionInput,
  type ElectionRef,
  type Group,
  type GroupVersion,
  type MembersPage,
  type Org,
  type RosterRow,
  type TallyPreview,
  type TallyProgress,
  type UserRef,
  type VersionResult,
} from './types';

const enc = encodeURIComponent;

/** 올릴 명단: 파일(csv·xls·xlsx) 또는 붙여 넣어 읽은 행 */
export type RosterSource = { file: File } | { rows: RosterRow[] };

export const adminApi = (api: ApiClient) => ({
  orgs: () => api.get<Org[]>('/orgs'),
  /** 학번으로 로그인한 적이 있는 사용자를 찾는다. */
  findUsers: (studentId: string) => api.get<UserRef[]>(`/users?studentId=${enc(studentId)}`),

  groups: (org: string) => api.get<Group[]>(`/orgs/${enc(org)}/groups`),
  createGroup: (org: string, name: string) => api.post<Group>(`/orgs/${enc(org)}/groups`, { name }),
  versions: (groupId: string) => api.get<GroupVersion[]>(`/groups/${enc(groupId)}/versions`),
  /** dryRun 이면 서버가 검증 결과만 돌려주고 저장하지 않는다. */
  uploadVersion: (groupId: string, source: RosterSource, dryRun: boolean) => {
    const path = `/groups/${enc(groupId)}/versions${dryRun ? '?dryRun=true' : ''}`;
    if ('rows' in source) return api.post<VersionResult>(path, { rows: source.rows });
    const form = new FormData();
    form.append('file', source.file);
    return api.postForm<VersionResult>(path, form);
  },
  members: (groupId: string, version: number, page = 1) =>
    api.get<MembersPage>(`/groups/${enc(groupId)}/versions/${version}/members?page=${page}`),

  createElection: (org: string, input: CreateElectionInput) =>
    api.post<ElectionRef>(`/orgs/${enc(org)}/elections`, input),
  updateElection: (id: string, input: Partial<CreateElectionInput>) =>
    api.patch<ElectionRef>(`/elections/${enc(id)}`, input),
  /** 순서가 위원 번호가 된다. 다시 지정하면 이미 낸 공개키는 지워진다. */
  setTrustees: (id: string, userIds: string[]) =>
    api.put<ElectionRef>(`/elections/${enc(id)}/trustees`, { userIds }),
  submitTrusteeKey: (id: string, pub: { h: string; pok: { c: string; z: string } }) =>
    api.post<ElectionRef>(`/elections/${enc(id)}/trustees/me/key`, pub),
  freeze: (id: string) => api.post<ElectionRef>(`/elections/${enc(id)}/freeze`),
  close: (id: string) => api.post<ElectionRef>(`/elections/${enc(id)}/close`),
  status: (id: string) => api.get<AdminStatus>(`/elections/${enc(id)}/admin`),
  tally: (id: string) => api.post<TallyProgress>(`/elections/${enc(id)}/tally`),
  tallyPreview: (id: string) => api.get<TallyPreview>(`/elections/${enc(id)}/tally`),
  /** 순위 선택 문항의 최저 득표 동률을 선거관리 기구가 정한 탈락 순서로 푼다. 공표 전에만. */
  tieBreak: (id: string, contest: number, order: number[]) =>
    api.post<ElectionRef>(`/elections/${enc(id)}/tally/tie-break`, { contest, order }),
  publish: (id: string) => api.post<ElectionRef>(`/elections/${enc(id)}/publish`),
});

export type AdminApi = ReturnType<typeof adminApi>;
