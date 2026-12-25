import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, errorMessage, isHttpError } from '@/common/lib';
import {
  type AuditEntry,
  type GrantItem,
  type GrantRole,
  type GrantScope,
  type Org,
  type QuotaRequest,
  adminApi,
} from '@/features/admin/models';

export {
  type MyQuota,
  type Org,
  type QuotaRequest,
  type QuotaReviewItem,
  type AuditCheck,
  type AuditEntry,
  type GrantItem,
  type GrantRole,
} from '@/features/admin/models';

const client = adminApi(api);
const retry = (count: number, e: unknown) =>
  !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2;

/** 한 번에 읽는 감사 로그 줄 수 */
export const AUDIT_PAGE_SIZE = 50;
/** 단체 이름 길이 (서버와 같다) */
export const ORG_NAME_MIN = 2;
export const ORG_NAME_MAX = 40;

// ── 내가 할 수 있는 일 ──

/** GET /me 의 권한 부여에서 이 화면이 쓰는 부분 */
export type MyGrant = {
  role: string | null;
  permission: string | null;
  resourceType: string;
  resourceId: string | null;
};

export type Access = {
  /** 시스템 관리자: 단체 확인 표시, 시스템 범위의 권한 부여 */
  systemAdmin: boolean;
  /** 전체 감사 로그와 체인 검사를 볼 수 있는지 */
  systemAudit: boolean;
  /** 내가 권한을 주고 회수할 수 있는 단체의 id */
  managedOrgIds: string[];
};

const SYSTEM_AUDIT_ROLES = ['SYSTEM_ADMIN', 'AUDITOR', 'OBSERVER'];

export function accessOf(grants: MyGrant[] | undefined): Access {
  const system = (grants ?? []).filter((g) => g.resourceType === 'SYSTEM');
  const managed = new Set<string>();
  for (const g of grants ?? [])
    if (
      g.resourceType === 'ORGANIZATION' &&
      g.resourceId &&
      (g.role === 'ORG_ADMIN' || g.permission === 'grant.manage')
    )
      managed.add(g.resourceId);
  return {
    systemAdmin: system.some((g) => g.role === 'SYSTEM_ADMIN'),
    systemAudit: system.some(
      (g) =>
        (g.role !== null && SYSTEM_AUDIT_ROLES.includes(g.role)) || g.permission === 'audit.view',
    ),
    managedOrgIds: [...managed],
  };
}

/** 권한을 살펴볼 범위 하나 */
export type ScopeChoice = {
  key: string;
  label: string;
  scope: GrantScope;
  /** 줄 수 있는 역할 */
  roles: GrantRole[];
};

const ORG_ROLES: GrantRole[] = [
  'ORG_ADMIN',
  'ELECTION_ADMIN',
  'ROSTER_MANAGER',
  'ELIGIBILITY_REVIEWER',
  'OBSERVER',
  'AUDITOR',
];

/**
 * 내가 권한을 주고 회수할 수 있는 범위. 단체 관리자는 자기 단체, 시스템 관리자는 시스템과 모든 단체.
 * 시스템 관리자가 남의 단체에 줄 수 있는 것은 단체 관리자와 감사뿐이다(서버가 그렇게 막는다).
 */
export function scopeChoices(access: Access, orgs: Org[] | undefined): ScopeChoice[] {
  const nameOf = (id: string) => orgs?.find((o) => o.id === id)?.name ?? id;
  const choices: ScopeChoice[] = access.managedOrgIds.map((id) => ({
    key: id,
    label: nameOf(id),
    scope: { resourceType: 'ORGANIZATION', resourceId: id },
    roles: ORG_ROLES,
  }));
  if (access.systemAdmin) {
    choices.push({
      key: 'SYSTEM',
      label: '시스템 전체',
      scope: { resourceType: 'SYSTEM', resourceId: null },
      roles: ['SYSTEM_ADMIN', 'AUDITOR'],
    });
    for (const o of orgs ?? [])
      if (!access.managedOrgIds.includes(o.id))
        choices.push({
          key: o.id,
          label: o.name,
          scope: { resourceType: 'ORGANIZATION', resourceId: o.id },
          roles: ['ORG_ADMIN', 'AUDITOR'],
        });
  }
  return choices;
}

const permissionLabels: Record<string, string> = {
  'org.create': '단체 만들기',
  'org.verify': '단체 확인 표시',
  'org.quota': '단체 수 한도 심사',
  'election.create': '선거 만들기',
  'election.edit': '선거 고치기',
  'election.freeze': '선거 확정',
  'election.close': '선거 마감',
  'election.extend': '투표 기간 연장',
  'election.cancel': '선거 취소와 종결',
  'electorate.view': '명부 보기',
  'electorate.participation': '참여 현황 보기',
  'result.view_ballots': '기명투표 기록 보기',
  'electorate.upload': '명부 올리기',
  'group.manage': '명단 관리',
  'group.use': '명단 쓰기',
  'tally.run': '개표',
  'result.publish': '결과 공표',
  'turnout.view_aggregate': '투표율 보기',
  'audit.view': '감사 로그 보기',
  'grant.manage': '권한 관리',
  'eligibility.review': '이의신청 심사',
};
export const permissionLabel = (permission: string) => permissionLabels[permission] ?? permission;

/** 회수할 수 없는 권한 옆에 적는 이유. 서버가 목록과 함께 알려 준다. */
export function revokeBlockedHint(code: 'LAST_ORG_ADMIN' | 'LAST_ELECTION_ADMIN'): string {
  return code === 'LAST_ORG_ADMIN'
    ? '단체에 남은 관리자가 한 명뿐이라 회수할 수 없어요. 다른 관리자를 먼저 추가해 주세요.'
    : '이 선거를 관리할 사람이 아무도 남지 않아서 회수할 수 없어요. 다른 관리자를 먼저 추가해 주세요.';
}

/** 403 은 서버 문장 대신 무엇을 하면 되는지 알려 준다. */
export function accessErrorMessage(e: unknown): string {
  if (isHttpError(e, 403)) {
    if (e.code === 'GRANT_EXCEEDS_OWN') return '내가 가진 것보다 큰 권한은 줄 수 없어요.';
    if (e.code === 'ORG_LIMIT')
      return '만들 수 있는 단체 수를 다 썼어요. 더 필요하면 한도를 늘려 달라고 요청해 주세요.';
    return '이 일을 할 권한이 없어요. 단체 관리자에게 권한을 받아 주세요.';
  }
  if (isHttpError(e, 404)) return '찾지 못했어요. 이미 지워졌거나 바뀌었을 수 있어요.';
  if (isHttpError(e, 409) && e.code === 'LAST_ELECTION_ADMIN')
    return revokeBlockedHint('LAST_ELECTION_ADMIN');
  return errorMessage(e);
}

// ── 단체 ──

export function orgNameError(name: string): string | null {
  const length = [...name.trim().replace(/\s+/g, ' ')].length;
  if (length < ORG_NAME_MIN) return `단체 이름을 ${ORG_NAME_MIN}자 이상 적어 주세요.`;
  if (length > ORG_NAME_MAX) return `단체 이름은 ${ORG_NAME_MAX}자까지 적을 수 있어요.`;
  return null;
}

/**
 * 단체를 만든다. 만든 사람이 그 단체의 관리자가 된다.
 * 시스템 관리자는 서버가 관리자 권한을 자동으로 주지 않으므로, selfAdminUserId 를 주면 이어서 자신에게 부여한다.
 */
export function useCreateOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, selfAdminUserId }: { name: string; selfAdminUserId?: string }) => {
      const org = await client.createOrg(name.trim());
      if (selfAdminUserId)
        await client.createGrant({
          userId: selfAdminUserId,
          role: 'ORG_ADMIN',
          resourceType: 'ORGANIZATION',
          resourceId: org.id,
        });
      return org;
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['orgs'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
        qc.invalidateQueries({ queryKey: ['org-quota'] }),
      ]),
  });
}

/** 시스템 관리자: "확인된 단체" 표시를 붙이거나 뗀다. */
export function useRenameOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; name: string }) =>
      client.renameOrg(input.id, input.name.trim().replace(/\s+/g, ' ')),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['orgs'] }),
        qc.invalidateQueries({ queryKey: ['elections'] }),
        qc.invalidateQueries({ queryKey: ['audit'] }),
      ]),
  });
}

export function useVerifyOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, verified }: { id: string; verified: boolean }) =>
      verified ? client.verifyOrg(id) : client.unverifyOrg(id),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['orgs'] }),
        qc.invalidateQueries({ queryKey: ['elections'] }),
        qc.invalidateQueries({ queryKey: ['audit'] }),
      ]),
  });
}

// ── 단체 수 한도 ──

export const QUOTA_REASON_MAX = 500;
export const QUOTA_NOTE_MAX = 200;

/** 내가 만들 수 있는 단체 수와 가장 최근에 낸 한도 요청 */
export function useMyQuota(enabled = true) {
  return useQuery({ queryKey: ['org-quota', 'mine'], queryFn: client.myQuota, enabled, retry });
}

/** 한도를 다 썼는지. 시스템 관리자는 한도가 없다. */
export const quotaReached = (q: { quota: number; used: number; unlimited: boolean } | undefined) =>
  !!q && !q.unlimited && q.used >= q.quota;

/** 요청할 수 있는 수: 지금 한도보다 크고 max 이하인 정수 */
export function quotaRequestError(
  draft: { reason: string; requested: string },
  q: { quota: number; max: number },
): string | null {
  const n = Number(draft.requested);
  if (!/^\d+$/.test(draft.requested.trim()) || n <= q.quota)
    return `지금 한도인 ${q.quota}개보다 큰 수를 적어 주세요.`;
  if (n > q.max) return `한도는 ${q.max}개까지 요청할 수 있어요.`;
  if (!draft.reason.trim()) return '왜 더 필요한지 적어 주세요.';
  return null;
}

export function useRequestQuota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (draft: { reason: string; requested: string }) =>
      client.requestQuota({ reason: draft.reason.trim(), requested: Number(draft.requested) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['org-quota'] }),
  });
}

/** 시스템 관리자: 한도 요청 목록 */
export function useQuotaInbox(enabled: boolean) {
  return useQuery({
    queryKey: ['org-quota', 'inbox'],
    queryFn: client.quotaRequests,
    enabled,
    retry,
  });
}

export type QuotaDecision =
  | { id: string; approve: true; granted?: number; note?: string }
  | { id: string; approve: false; note: string };

export function useDecideQuota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: QuotaDecision): Promise<QuotaRequest> =>
      d.approve
        ? client.approveQuota(d.id, {
            ...(d.granted !== undefined ? { granted: d.granted } : {}),
            ...(d.note?.trim() ? { note: d.note.trim() } : {}),
          })
        : client.rejectQuota(d.id, d.note.trim()),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['org-quota'] }),
        qc.invalidateQueries({ queryKey: ['audit'] }),
      ]),
  });
}

// ── 권한 ──

const grantsKey = (scope: GrantScope) => ['grants', scope.resourceType, scope.resourceId];

export function useGrants(scope: GrantScope | undefined) {
  return useQuery({
    queryKey: scope ? grantsKey(scope) : ['grants', 'none'],
    queryFn: () => client.grants(scope!),
    enabled: !!scope,
    retry,
  });
}

export type GrantDraft = { studentId: string; role: GrantRole; expiresOn: string };

/** 학번으로 사람을 찾아 역할을 준다. 만료일을 적으면 그날 자정 직전까지다. */
export function useGiveGrant(scope: GrantScope | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (draft: GrantDraft): Promise<GrantItem & { name: string }> => {
      if (!scope) throw new Error('범위를 골라 주세요.');
      const studentId = draft.studentId.trim();
      if (!/^\d{8}$/.test(studentId)) throw new Error('학번 8자리를 적어 주세요.');
      let expiresAt: string | undefined;
      if (draft.expiresOn) {
        const end = new Date(`${draft.expiresOn}T23:59:59`);
        if (Number.isNaN(end.getTime()) || end <= new Date())
          throw new Error('만료일은 오늘 이후로 골라 주세요.');
        expiresAt = end.toISOString();
      }
      const found = await client.findUsers(studentId);
      if (found.length === 0)
        throw new Error(
          `학번 ${studentId}: 찾지 못했어요. 한 번 이상 로그인한 사람에게만 줄 수 있어요.`,
        );
      if (found.length > 1) throw new Error(`학번 ${studentId}: 같은 학번의 계정이 여러 개예요.`);
      const grant = await client.createGrant({
        userId: found[0].id,
        role: draft.role,
        resourceType: scope.resourceType,
        ...(scope.resourceId ? { resourceId: scope.resourceId } : {}),
        ...(expiresAt ? { expiresAt } : {}),
      });
      return { ...grant, name: found[0].name };
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['grants'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
        qc.invalidateQueries({ queryKey: ['audit'] }),
      ]),
  });
}

export function useRevokeGrant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => client.revokeGrant(id),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['grants'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
        qc.invalidateQueries({ queryKey: ['audit'] }),
      ]),
  });
}

// ── 감사 로그 ──

/** 최근 것부터 쪽을 나눠 읽는다. electionId 가 없으면 전체 기록이다. */
export function useAuditLog(electionId: string | undefined, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['audit', electionId ?? 'all'],
    queryFn: ({ pageParam }) =>
      client.audit({ electionId, before: pageParam, limit: AUDIT_PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled,
    retry,
  });
}

/** 체인을 처음부터 다시 계산해 달라고 한다. 누를 때만 부른다. */
export function useAuditCheck() {
  return useMutation({ mutationFn: client.auditCheck });
}

const actionLabels: Record<string, string> = {
  'org.create': '단체를 만들었어요',
  'personal.create': '단체 없이 투표를 만들 자리를 마련했어요',
  'org.verify': '확인된 단체로 표시했어요',
  'org.unverify': '확인 표시를 뗐어요',
  'org.rename': '단체 이름을 바꿨어요',
  'org.quota.request': '단체 수 한도를 늘려 달라고 요청했어요',
  'org.quota.approve': '단체 수 한도를 늘렸어요',
  'org.quota.reject': '단체 수 한도 요청을 돌려보냈어요',
  'grant.create': '권한을 줬어요',
  'grant.revoke': '권한을 회수했어요',
  'user.lookup': '학번으로 사람을 찾았어요',
  'group.create': '명단을 만들었어요',
  'roster.version.create': '명단을 올렸어요',
  'roster.members.view': '명단을 봤어요',
  'grant.bootstrap': '시스템 관리자로 등록했어요',
  'eligibility.request': '이의신청을 받았어요',
  'election.tally.failed': '개표에 실패했어요',
  'election.create': '선거 초안을 만들었어요',
  'election.edit': '선거를 고쳤어요',
  'election.trustees.set': '개표 위원을 지정했어요',
  'election.trustee.key': '개표 위원이 공개키를 냈어요',
  'election.freeze': '선거를 확정했어요',
  'election.close': '선거를 마감했어요',
  'election.tally': '개표했어요',
  'election.publish': '결과를 공표했어요',
  'token.issue': '투표권을 발급했어요',
  'election.extend': '투표 기간을 연장했어요',
  'election.cancel': '선거를 취소했어요',
  'election.delete': '선거 초안을 파기했어요',
  'election.close_unopened': '개표하지 않고 선거를 끝냈어요',
  'election.invalidate': '선거를 무효로 처리했어요',
  'election.tally.force': '개표 기준에 못 미쳤지만 강제로 개표하기로 했어요',
  'election.tally.release': '개표 기준을 넘은 것을 확인했어요',
  'action.propose': '승인이 필요한 일을 요청했어요',
  'action.approve': '요청을 승인했어요',
  'action.reject': '요청을 반려했어요',
  'action.withdraw': '요청을 거뒀어요',
  'action.expire': '요청이 실행되지 않고 끝났어요',
  'eligibility.approve': '이의신청을 승인했어요',
  'eligibility.reject': '이의신청을 반려했어요',
  'electorate.view': '선거인 명부를 봤어요',
  'electorate.add': '선거인을 추가했어요',
  'electorate.update': '선거인 정보를 고쳤어요',
  'electorate.remove': '선거인을 명부에서 지웠어요',
  'electorate.retake': '명단에서 명부를 다시 가져왔어요',
  'electorate.clear': '선거인 명부를 비웠어요',
  'electorate.exclude': '선거인을 제외했어요',
  'participation.access': '참여 현황 열람을 승인받았어요',
  'participation.view': '참여 현황을 봤어요',
  'participation.export': '참여 현황을 파일로 내보냈어요',
  'openballot.cast': '기명투표의 표를 받았어요',
  'openballot.recast': '기명투표의 표를 다시 받았어요',
  'openballot.view': '기명투표의 사람별 선택을 봤어요',
};

/** 거부 기록에 붙는 이름 가운데 권한 이름이 아닌 것 */
const deniedLabels: Record<string, string> = {
  'election.view': '선거 보기',
  'election.trustee.key': '공개키 제출',
  'token.issue': '투표권 발급',
  'user.lookup': '사람 찾기',
  'grant.create': '권한 부여',
  'auth.login': '로그인',
};

/** 기록의 행위를 사람이 읽는 말로. 거부된 시도는 앞에 "거부됨"을 붙인다. */
export function auditActionLabel(action: string): string {
  if (actionLabels[action]) return actionLabels[action];
  if (action.endsWith('.denied')) {
    const base = action.slice(0, -'.denied'.length);
    return `거부됨: ${permissionLabels[base] ?? deniedLabels[base] ?? base}`;
  }
  return action;
}

export const isDenied = (entry: AuditEntry) => entry.action.endsWith('.denied');

/** detail 을 "키: 값" 한 줄로. 긴 값(해시, id)은 앞부분만 보여 준다. */
export function auditDetailText(detail: AuditEntry['detail']): string {
  if (!detail) return '';
  return Object.entries(detail)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => {
      const text = typeof v === 'string' ? v : JSON.stringify(v);
      return `${k}: ${text.length > 28 ? `${text.slice(0, 24)}…` : text}`;
    })
    .join(', ');
}

export const shortId = (id: string) => (id.length > 10 ? `…${id.slice(-6)}` : id);
