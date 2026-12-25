import { useState } from 'react';

import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, isHttpError } from '@/common/lib';
import { downloadText } from '@/common/utils';
import {
  type AdminStatus,
  type CreateElectionInput,
  type KnownGroup,
  type VersionResult,
  adminApi,
  loadKnownGroups,
  parseRosterText,
  rejectedCsv,
  rememberGroup,
  rememberVersion,
} from '@/features/admin/models';

const client = adminApi(api);
const retry = (count: number, e: unknown) =>
  !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2;

const statusQuery = (id: string) => ({
  queryKey: ['admin-status', id],
  queryFn: () => client.status(id),
  retry,
  refetchInterval: 60_000,
});

export function useAdminStatus(id: string, enabled = true) {
  return useQuery({ ...statusQuery(id), enabled });
}

export function useAdminStatuses(ids: string[]) {
  const results = useQueries({ queries: ids.map(statusQuery) });
  const map = new Map<string, AdminStatus>();
  ids.forEach((id, i) => {
    const d = results[i]?.data;
    if (d) map.set(id, d);
  });
  return map;
}

export function useCreateElection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ org, input }: { org: string; input: CreateElectionInput }) =>
      client.createElection(org, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['elections'] }),
  });
}

export type ElectionAction = 'freeze' | 'close' | 'tally' | 'publish';

/** 확정·조기 종료·집계·공표. 끝나면 관련 조회를 새로 받는다. */
export function useElectionAction(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: ElectionAction) => client[action](id),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['elections'] });
      void qc.invalidateQueries({ queryKey: ['election', id] });
      void qc.invalidateQueries({ queryKey: ['admin-status', id] });
      void qc.invalidateQueries({ queryKey: ['result', id] });
    },
  });
}

export function useSetTrustees(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userIds: string[]) => client.setTrustees(id, userIds),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin-status', id] }),
  });
}

/** 개표 위원 본인의 공개키 제출. 보내는 것은 { h, pok } 뿐이다. */
export function useSubmitTrusteeKey(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pub: { h: string; pok: { c: string; z: string } }) =>
      client.submitTrusteeKey(id, { h: pub.h, pok: pub.pok }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin-status', id] }),
  });
}

// ── 명단 ──
const storage = (): Pick<Storage, 'getItem' | 'setItem'> => {
  try {
    return globalThis.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => undefined };
  }
};

export function useKnownGroups() {
  const [groups, setGroups] = useState<KnownGroup[]>(() => loadKnownGroups(storage()));
  const create = useMutation({
    mutationFn: async ({ org, name }: { org: string; name: string }) => {
      const g = await client.createGroup(org, name);
      setGroups(rememberGroup(storage(), { id: g.id, orgId: org, name: g.name ?? name }));
      return g;
    },
  });
  const upload = useMutation({
    mutationFn: async ({
      groupId,
      file,
      text,
    }: {
      groupId: string;
      file?: File;
      text?: string;
    }) => {
      let result: VersionResult;
      if (file) result = await client.uploadVersionFile(groupId, file);
      else {
        const rows = parseRosterText(text ?? '');
        if (rows.length === 0)
          throw new Error('읽을 수 있는 줄이 없어요. 학번으로 시작하는 줄을 넣어 주세요.');
        result = await client.uploadVersionRows(groupId, rows);
      }
      setGroups(rememberVersion(storage(), groupId, result));
      return result;
    },
  });
  return { groups, create, upload };
}

export function useMembers(groupId: string | undefined, version: number | undefined) {
  return useQuery({
    queryKey: ['members', groupId, version],
    queryFn: () => client.members(groupId!, version!),
    enabled: !!groupId && version !== undefined,
    retry,
  });
}

export const downloadRejected = (rejected: VersionResult['rejected']) =>
  downloadText('gpyo-rejected-rows.csv', rejectedCsv(rejected), 'text/csv;charset=utf-8');
