import { useState } from 'react';

import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { api, isHttpError } from '@/common/lib';
import { downloadText } from '@/common/utils';
import {
  type AdminStatus,
  type CreateElectionInput,
  type ElectionVisibility,
  type GroupVersion,
  type UserRef,
  type VersionResult,
  adminApi,
  parseStudentIds,
  rejectedCsv,
} from '@/features/admin/models';

import { type RosterDraft, type TemplateChoice, cleanGroupName, sourceOf } from './roster-admin';

const client = adminApi(api);
const retry = (count: number, e: unknown) =>
  !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2;

// ── 단체 ──

/** 단체 이름. 권한 부여에는 단체 id 만 있어서 이름은 여기서 찾는다. */
export function useOrgs(enabled = true) {
  return useQuery({
    queryKey: ['orgs'],
    queryFn: client.orgs,
    retry,
    enabled,
    staleTime: 5 * 60_000,
  });
}

// ── 선거 ──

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
    /** org 가 없으면 단체 없이 만든다 */
    mutationFn: ({ org, input }: { org?: string; input: CreateElectionInput }) =>
      org ? client.createElection(org, input) : client.createPersonalElection(input),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['elections'] }),
        // 단체 없이 처음 만들면 관리할 투표가 생긴다
        qc.invalidateQueries({ queryKey: ['me'] }),
      ]),
  });
}

/** 초안을 고친다. 확정한 뒤에는 서버가 거절한다. */
export function useUpdateElection(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateElectionInput) => client.updateElection(id, input),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['elections'] }),
        qc.invalidateQueries({ queryKey: ['election', id] }),
        qc.invalidateQueries({ queryKey: ['admin-status', id] }),
      ]),
  });
}

/**
 * 공개 범위를 바꾼다. 초안이 아니어도 된다. 바뀌면 이 선거를 보여 주는 조회를 모두 새로 받는다:
 * 범위가 좁아지면 지금 보던 사람에게도 더는 보이지 않을 수 있다.
 */
export function useSetVisibility(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (visibility: ElectionVisibility) => client.setVisibility(id, visibility),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['election', id] }),
        qc.invalidateQueries({ queryKey: ['admin-status', id] }),
        qc.invalidateQueries({ queryKey: ['turnout', id] }),
        qc.invalidateQueries({ queryKey: ['result', id] }),
      ]),
  });
}

/** 초안 파기. 지우고 나면 그 선거의 화면은 더 볼 수 없으므로 목록만 새로 읽는다. */
export function useDeleteDraft(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => client.deleteElection(id),
    onSuccess: () => {
      for (const key of ['election', 'admin-status', 'election-actions', 'grants', 'electorate'])
        qc.removeQueries({ queryKey: key === 'grants' ? ['grants', 'ELECTION', id] : [key, id] });
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['elections'] }),
        qc.invalidateQueries({ queryKey: ['election-actions', 'inbox'] }),
      ]);
    },
  });
}

/** 참여할 사람이 여는 투표 주소 */
export const electionAddress = (origin: string, id: string) =>
  `${origin}/elections/${encodeURIComponent(id)}`;

/**
 * 투표 주소를 왜 보내야 하는지. 명부 없는 선거는 확인된 단체의 것만 다른 사람의 첫 화면에 나온다.
 * 서버(gpyo-api 의 ElectionsService.list)와 같은 조건이다.
 */
export function addressNote(
  status: Pick<AdminStatus, 'status' | 'electorateMode' | 'org'>,
): string {
  if (status.status === 'DRAFT')
    return '아직 초안이라서 이 주소로는 투표할 수 없어요. 확정한 뒤에 보내 주세요.';
  if (status.electorateMode === 'OPEN' && status.org?.verified !== true)
    return '이 투표는 다른 사람의 첫 화면에 저절로 나오지 않아요. 참여할 사람에게 이 주소를 보내 주세요.';
  return '선거를 안내할 때 이 주소를 보내 주세요.';
}

export type ElectionAction = 'tally' | 'publish';

/**
 * 집계와 공표. 끝나면 관련 조회를 새로 받는다.
 *
 * 집계는 서버가 게시판의 모든 표를 다시 검증하는 일이라, 표가 많으면 한 요청에 끝나지 않는다.
 * 서버가 "여기까지 했다"고 답하면 끝날 때까지 같은 요청을 이어서 보내고, 어디까지 했는지를 `verifying` 으로 알려 준다.
 */
export function useElectionAction(id: string) {
  const qc = useQueryClient();
  const [verifying, setVerifying] = useState<{ verified: number; total: number } | null>(null);
  const mutation = useMutation({
    mutationFn: async (action: ElectionAction) => {
      if (action !== 'tally') return client[action](id);
      try {
        for (;;) {
          const res = await client.tally(id);
          if (!res.verifying) return res;
          setVerifying(res.verifying);
        }
      } finally {
        setVerifying(null);
      }
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['elections'] }),
        qc.invalidateQueries({ queryKey: ['election', id] }),
        qc.invalidateQueries({ queryKey: ['admin-status', id] }),
        qc.invalidateQueries({ queryKey: ['tally-preview', id] }),
        qc.invalidateQueries({ queryKey: ['result', id] }),
        qc.invalidateQueries({ queryKey: ['tally', id] }),
      ]),
  });
  return { ...mutation, verifying };
}

/** 개표했지만 아직 공표하지 않은 결과. 개표를 마친 뒤에만 받는다. */
export function useTallyPreview(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['tally-preview', id],
    queryFn: () => client.tallyPreview(id),
    enabled,
  });
}

/** 순위 선택 문항의 최저 득표 동률을 선거관리 기구가 정한 탈락 순서로 푼다. */
export function useTieBreak(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ contest, order }: { contest: number; order: number[] }) =>
      client.tieBreak(id, contest, order),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tally-preview', id] }),
  });
}

/**
 * 학번으로 개표 위원을 지정한다. 적은 순서가 위원 번호가 된다.
 * 학번마다 사용자를 찾고, 한 명이라도 찾지 못하면 아무것도 바꾸지 않는다.
 */
export function useAssignTrustees(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (text: string) => {
      const studentIds = parseStudentIds(text);
      if (studentIds.length === 0) throw new Error('개표 위원의 학번을 적어 주세요.');
      const users: UserRef[] = [];
      for (const studentId of studentIds) {
        const found = await client.findUsers(studentId);
        if (found.length === 0)
          throw new Error(
            `학번 ${studentId}: 찾지 못했어요. 한 번 이상 로그인한 사람만 지정할 수 있어요.`,
          );
        if (found.length > 1) throw new Error(`학번 ${studentId}: 같은 학번의 계정이 여러 개예요.`);
        users.push(found[0]);
      }
      if (new Set(users.map((u) => u.id)).size !== users.length)
        throw new Error('같은 사람이 두 번 들어 있어요.');
      const result = await client.setTrustees(
        id,
        users.map((u) => u.id),
      );
      // 번호가 바뀐 위원은 낸 공개키가 지워져서 다시 내야 한다
      const resubmit = users.filter((u) => result.resubmit?.includes(u.id)).map((u) => u.name);
      return { users, resubmit };
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-status', id] }),
        qc.invalidateQueries({ queryKey: ['election', id] }),
        qc.invalidateQueries({ queryKey: ['elections'] }),
      ]),
  });
}

/** 문턱 방식의 키 절차를 새 이름으로 처음부터 다시 시작한다. 앞선 기록은 버린다. */
export function useRestartKeygen(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => client.restartKeygen(id),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-status', id] }),
        qc.invalidateQueries({ queryKey: ['election', id] }),
        qc.invalidateQueries({ queryKey: ['keygen', id] }),
      ]),
  });
}

/** 개표 위원 본인의 공개키 제출. 보내는 것은 { h, pok } 뿐이다. */
export function useSubmitTrusteeKey(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pub: { h: string; pok: { c: string; z: string } }) =>
      client.submitTrusteeKey(id, { h: pub.h, pok: pub.pok }),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['election', id] }),
        qc.invalidateQueries({ queryKey: ['admin-status', id] }),
      ]),
  });
}

// ── 명단 ──

export function useGroups(org: string | undefined) {
  return useQuery({
    queryKey: ['groups', org],
    queryFn: () => client.groups(org!),
    enabled: !!org,
    retry,
  });
}

export function useCreateGroup(org: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => {
      if (!org) throw new Error('단체를 정해 주세요.');
      return client.createGroup(org, name);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['groups', org] }),
  });
}

const versionsQuery = (groupId: string) => ({
  queryKey: ['group-versions', groupId],
  queryFn: () => client.versions(groupId),
  retry,
});

export function useGroupVersions(groupId: string | undefined) {
  return useQuery({ ...versionsQuery(groupId ?? ''), enabled: !!groupId });
}

export type VersionChoice = GroupVersion & { groupId: string; groupName: string };

/** 선거를 만들 때 고를 수 있는 명단 버전 전부 (단체의 명단마다 최신 버전이 먼저). */
export function useVersionChoices(org: string | undefined) {
  const groups = useGroups(org);
  const list = (groups.data ?? []).filter((g) => g.latestVersion !== null);
  const results = useQueries({ queries: list.map((g) => versionsQuery(g.id)) });
  const choices: VersionChoice[] = list.flatMap((g, i) =>
    (results[i]?.data ?? []).map((v) => ({ ...v, groupId: g.id, groupName: g.name })),
  );
  return {
    choices,
    isPending: groups.isPending || results.some((r) => r.isPending),
    error: groups.error ?? results.find((r) => r.error)?.error ?? null,
  };
}

export type RosterUploadInput = { draft: RosterDraft; template: TemplateChoice };

/**
 * 명단 올리기는 두 단계다: 미리 보기(서버가 검증만 하고 저장하지 않는다) → 저장.
 * 두 번 모두 같은 파일·같은 행을 보낸다.
 */
export function useRosterUpload(groupId: string | undefined) {
  const qc = useQueryClient();
  const send = (input: RosterUploadInput, dryRun: boolean): Promise<VersionResult> => {
    if (!groupId) throw new Error('명단을 골라 주세요.');
    return client.uploadVersion(groupId, sourceOf(input.draft, input.template), dryRun);
  };
  const preview = useMutation({ mutationFn: (input: RosterUploadInput) => send(input, true) });
  const save = useMutation({
    mutationFn: (input: RosterUploadInput) => send(input, false),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['groups'] }),
        qc.invalidateQueries({ queryKey: ['group-versions', groupId] }),
        qc.invalidateQueries({ queryKey: ['members', groupId] }),
      ]),
  });
  return {
    preview,
    save,
    reset: () => {
      preview.reset();
      save.reset();
    },
  };
}

export function useRenameGroup(org: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; name: string }) =>
      client.renameGroup(input.id, cleanGroupName(input.name)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['groups', org] }),
  });
}

/**
 * 명단 삭제도 두 단계다: 확인(서버가 지울 수 있는지와 지워질 양만 알려 준다) → 삭제.
 * 쓰는 선거가 있으면 두 단계 모두 409 ROSTER_IN_USE 로 끝난다.
 */
export function useDeleteGroup(org: string | undefined) {
  const qc = useQueryClient();
  const check = useMutation({ mutationFn: (id: string) => client.deleteGroup(id, true) });
  const remove = useMutation({
    mutationFn: (id: string) => client.deleteGroup(id, false),
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: ['group-versions', id] });
      qc.removeQueries({ queryKey: ['members', id] });
      return qc.invalidateQueries({ queryKey: ['groups', org] });
    },
  });
  return {
    check,
    remove,
    reset: () => {
      check.reset();
      remove.reset();
    },
  };
}

/** 명단의 한 쪽. 검색어는 서버로 보내 명단 전체에서 찾는다. */
export function useMembers(
  groupId: string | undefined,
  version: number | undefined,
  page = 1,
  q = '',
) {
  return useQuery({
    queryKey: ['members', groupId, version, page, q],
    queryFn: () => client.members(groupId!, version!, page, q),
    enabled: !!groupId && version !== undefined,
    placeholderData: keepPreviousData,
    retry,
  });
}

export const downloadRejected = (rejected: VersionResult['rejected']) =>
  downloadText('gpyo-rejected-rows.csv', rejectedCsv(rejected), 'text/csv;charset=utf-8');

/** 내가 권한을 받은 단체들에 이름을 붙인다. 이름을 아직 못 받았으면 id 를 보여 준다. */
export function useManagedOrgs(orgIds: string[]): { id: string; name: string }[] {
  const orgs = useOrgs(orgIds.length > 0);
  return orgIds.map((id) => ({ id, name: orgs.data?.find((o) => o.id === id)?.name ?? id }));
}
