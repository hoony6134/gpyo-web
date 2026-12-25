import { type ApiClient } from '@/common/lib';

import {
  type AdminStatus,
  type CreateElectionInput,
  type CreatedElection,
  type MembersPage,
  type RosterRow,
  type VersionResult,
} from './types';

const enc = encodeURIComponent;

export const adminApi = (api: ApiClient) => ({
  createGroup: (org: string, name: string) =>
    api.post<{ id: string; name: string }>(`/orgs/${enc(org)}/groups`, { name }),
  uploadVersionFile: (groupId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.postForm<VersionResult>(`/groups/${enc(groupId)}/versions`, form);
  },
  uploadVersionRows: (groupId: string, rows: RosterRow[]) =>
    api.post<VersionResult>(`/groups/${enc(groupId)}/versions`, { rows }),
  members: (groupId: string, version: number, page = 1) =>
    api.get<MembersPage>(`/groups/${enc(groupId)}/versions/${version}/members?page=${page}`),

  createElection: (org: string, input: CreateElectionInput) =>
    api.post<CreatedElection>(`/orgs/${enc(org)}/elections`, input),
  updateElection: (id: string, input: Partial<CreateElectionInput>) =>
    api.patch<unknown>(`/elections/${enc(id)}`, input),
  setTrustees: (id: string, userIds: string[]) =>
    api.put<unknown>(`/elections/${enc(id)}/trustees`, { userIds }),
  submitTrusteeKey: (id: string, pub: { h: string; pok: { c: string; z: string } }) =>
    api.post<unknown>(`/elections/${enc(id)}/trustees/me/key`, pub),
  freeze: (id: string) => api.post<unknown>(`/elections/${enc(id)}/freeze`),
  close: (id: string) => api.post<unknown>(`/elections/${enc(id)}/close`),
  status: (id: string) => api.get<AdminStatus>(`/elections/${enc(id)}/admin`),
  tally: (id: string) => api.post<unknown>(`/elections/${enc(id)}/tally`),
  publish: (id: string) => api.post<unknown>(`/elections/${enc(id)}/publish`),
});

export type AdminApi = ReturnType<typeof adminApi>;
