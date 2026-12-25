import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, dayjs, isHttpError } from '@/common/lib';
import { downloadText } from '@/common/utils';
import {
  type ActionChange,
  type ActionInput,
  type ActionKind,
  type ActionResponse,
  type AdminStatus,
  type ElectionRole,
  type ElectorateChangeInput,
  type GrantItem,
  type ListQuery,
  type MarkParticipantsInput,
  type ParticipantFilter,
  type ParticipationBasis,
  type ParticipationFilter,
  type ParticipationRow,
  type PendingAction,
  type UserRef,
  lifecycleApi,
} from '@/features/admin/models';

import { otherApproversOf } from './election-form';
import { groupByElection, useReviewInbox } from './use-requests';

export {
  type ActionChange,
  type ActionInput,
  type ActionKind,
  type ActionResponse,
  type ElectionRole,
  type ElectorateChangeInput,
  type ElectorateList,
  type ElectorateRow,
  type OpenBallotList,
  type ParticipantCompare,
  type ParticipantFilter,
  type ParticipantPage,
  type ParticipantRow,
  type ParticipationBasis,
  type ParticipationFilter,
  type ParticipationPage,
  type ParticipationRow,
  type PendingAction,
  ELECTION_ROLES,
} from '@/features/admin/models';

const client = lifecycleApi(api);
const retry = (count: number, e: unknown) =>
  !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2;

export const ACTION_REASON_MAX = 500;

// ── 이 선거에서 내가 할 수 있는 일 ──

export type ElectionCan = {
  /** 진행 현황(투표율, 위원, 설정)을 볼 수 있는지 */
  monitor: boolean;
  edit: boolean;
  freeze: boolean;
  earlyClose: boolean;
  extend: boolean;
  /** 취소, 미개표 종결, 강제 개표, 무효 처리 */
  cancel: boolean;
  /** 이의신청 심사와 확정 뒤 선거인 제외 */
  review: boolean;
  /** 선거인 명부를 볼 수 있는지 (고치는 것은 edit) */
  electorate: boolean;
  /** 참여 현황: 누가 투표권을 받았고 누가 아직인지 */
  participation: boolean;
  tally: boolean;
  publish: boolean;
  viewBallots: boolean;
  /** 이 선거의 권한을 주고 회수할 수 있는지 */
  grants: boolean;
  /** 다자 승인 요청 목록을 볼 수 있는지 */
  actions: boolean;
};

/**
 * 선거 정보의 me.permissions 로 화면에 무엇을 보여 줄지 정한다.
 * 버튼을 감추는 용도일 뿐이고, 실제 허용 여부는 서버가 요청마다 다시 확인한다.
 */
export function electionCan(permissions: string[] | undefined): ElectionCan {
  const has = (p: string) => !!permissions?.includes(p);
  const can = {
    monitor: has('turnout.view_aggregate'),
    edit: has('election.edit'),
    freeze: has('election.freeze'),
    earlyClose: has('election.close'),
    extend: has('election.extend'),
    cancel: has('election.cancel'),
    review: has('eligibility.review'),
    electorate: has('election.edit') || has('electorate.view'),
    participation: has('electorate.participation'),
    tally: has('tally.run'),
    publish: has('result.publish'),
    viewBallots: has('result.view_ballots'),
    grants: has('grant.manage'),
  };
  return {
    ...can,
    actions:
      can.freeze ||
      can.earlyClose ||
      can.extend ||
      can.cancel ||
      can.review ||
      can.participation ||
      can.monitor ||
      has('audit.view'),
  };
}

// ── 행위 ──

const kindLabels: Record<ActionKind, string> = {
  FREEZE: '선거 확정',
  EXTEND: '투표 기간 연장',
  EARLY_CLOSE: '조기 종료',
  CANCEL: '선거 취소',
  CLOSE_UNOPENED: '미개표 종결',
  FORCE_TALLY: '강제 개표',
  INVALIDATE: '무효 처리',
  EXPORT_VOTER_LIST: '참여 현황 열람',
  ROSTER_CHANGE_AFTER_FREEZE: '확정 후 명부 변경',
};
export const actionKindLabel = (kind: string) => kindLabels[kind as ActionKind] ?? kind;

/** 요청의 제목. 같은 승인 규칙을 쓰는 일이라도 무엇을 하려는지에 맞는 이름으로 부른다. */
export function actionTitle(action: Pick<PendingAction, 'kind' | 'change'>): string {
  if (action.change?.op === 'MARK_INVALID') return '참여자 무효 처리';
  if (action.change?.op === 'MARK_VALID') return '참여자 무효 처리 되돌리기';
  return actionKindLabel(action.kind);
}

/** 승인하는 사람이 결정하기 전에 알아야 할 것. 요청의 내용만으로 충분하면 null */
export function actionNote(action: Pick<PendingAction, 'kind' | 'status'>): string | null {
  if (action.status !== 'PENDING') return null;
  if (action.kind === 'FREEZE')
    return '확정하면 문항과 규칙을 바꿀 수 없어요. 선거 화면에서 설정을 살펴본 뒤에 정해 주세요. 그사이 초안이 바뀌면 이 요청은 끝나요.';
  if (action.kind === 'FORCE_TALLY')
    return '투표율이 개표 기준에 못 미쳤지만 표를 열자는 요청이에요. 실행하면 기준에 못 미쳤다는 사실과 아래 이유가 결과에 함께 나와요.';
  return null;
}

/** 명부를 바꾸는 요청이 무엇을 하려는지 한 문장으로. 승인하는 사람이 읽는다. */
export function changeSummary(change: ActionChange | null | undefined): string | null {
  if (!change) return null;
  const who = [change.name, change.studentId].filter(Boolean).join(' ');
  const category = (c: string | null) => c ?? '분류 없음';
  const count = `${(change.count ?? 0).toLocaleString('ko-KR')}명`;
  switch (change.op) {
    case 'MARK_INVALID':
      return `참여자 ${count}을 무효로 처리해요. 유효 참여 수에서만 빠지고 표는 그대로 남아요.`;
    case 'MARK_VALID':
      return `참여자 ${count}의 무효 처리를 되돌려요.`;
    case 'EXCLUDE':
      return `${who} 선거인을 제외해요.`;
    case 'ADD':
      return `${who} 선거인을 추가해요. 분류는 ${category(change.category)}이에요.`;
    case 'UPDATE':
      return change.was
        ? `${change.studentId ?? ''} 선거인의 이름을 ${change.was.name}에서 ${change.name ?? ''}(으)로, 분류를 ${category(change.was.category)}에서 ${category(change.category)}(으)로 고쳐요.`.trim()
        : `${who} 선거인의 정보를 고쳐요.`;
    case 'REMOVE':
      return `${who} 선거인을 명부에서 지워요.`;
    case 'RETAKE':
      return `${change.rosterLabel ?? '지정한 명단'}에서 명부를 다시 가져와요.${change.categoryFilter ? ` 분류가 ${change.categoryFilter}인 사람만 넣어요.` : ''}`;
    case 'CLEAR':
      return '선거인 명부를 전부 비워요.';
    default:
      return null;
  }
}

const statusLabels: Record<string, { label: string; tone: 'positive' | 'warning' | 'neutral' }> = {
  PENDING: { label: '승인 대기', tone: 'warning' },
  EXECUTED: { label: '실행됨', tone: 'positive' },
  REJECTED: { label: '반려됨', tone: 'neutral' },
  // 기한이 지났거나, 초안이 바뀌거나 선거가 끝나서 실행할 수 없게 된 요청
  EXPIRED: { label: '실행 안 됨', tone: 'neutral' },
  WITHDRAWN: { label: '거둠', tone: 'neutral' },
};
export const actionStatusBadge = (status: string) =>
  statusLabels[status] ?? { label: status, tone: 'neutral' as const };

/** 이 행위를 지금 요청하면 다른 사람의 승인이 몇 명 필요한지 (0 = 바로 실행) */
export const approversNeeded = (status: Pick<AdminStatus, 'approvalRules'>, kind: ActionKind) =>
  otherApproversOf(status.approvalRules, kind);

/**
 * 지금 연장할 수 있는 범위. 서버(gpyo-api 의 lifecycle.service)와 같은 규칙이다:
 * 연장을 허용한 선거이고, 개표 기준에 못 미쳤고, 횟수가 남았을 때만. 한 번에 늘릴 수 있는 길이는
 * 설정한 분(maxMinutes) 또는 처음 정한 투표 기간까지다.
 */
export function extensionWindow(
  status: Pick<
    AdminStatus,
    'rules' | 'opensAt' | 'closesAt' | 'extensions' | 'quorumMet' | 'forcedTally'
  > & { status: string },
  now = new Date(),
): { allowed: false; why: string } | { allowed: true; min: Date; max: Date; left: number } {
  const rule = status.rules.extension;
  if (rule?.enabled !== true) return { allowed: false, why: '연장을 허용하지 않은 선거예요.' };
  if (status.status !== 'OPEN' && status.status !== 'CLOSED')
    return { allowed: false, why: '투표 중이거나 마감한 뒤 개표 전일 때만 연장할 수 있어요.' };
  if (status.forcedTally)
    return { allowed: false, why: '강제로 개표하기로 한 선거라서 연장할 수 없어요.' };
  if (status.rules.quorum?.enabled !== true)
    return { allowed: false, why: '개표 기준이 없는 선거는 연장할 수 없어요.' };
  if (status.quorumMet === true)
    return { allowed: false, why: '이미 개표 기준을 넘어서 연장할 수 없어요.' };
  const max = Number.isInteger(rule.max) && rule.max! >= 1 ? Math.min(rule.max!, 10) : 1;
  const used = status.extensions?.length ?? 0;
  if (used >= max) return { allowed: false, why: `정해 둔 ${max}번을 모두 연장했어요.` };
  const first = status.extensions?.[0]?.previousClosesAt ?? status.closesAt;
  const original = dayjs(first).diff(dayjs(status.opensAt), 'minute');
  const minutes =
    typeof rule.maxMinutes === 'number' && rule.maxMinutes > 0 ? rule.maxMinutes : original;
  const from = dayjs(status.closesAt).isAfter(now) ? dayjs(status.closesAt) : dayjs(now);
  return {
    allowed: true,
    min: from.toDate(),
    max: from.add(minutes, 'minute').toDate(),
    left: max - used,
  };
}

const invalidateElection = (qc: ReturnType<typeof useQueryClient>, id: string) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: ['elections'] }),
    qc.invalidateQueries({ queryKey: ['election', id] }),
    qc.invalidateQueries({ queryKey: ['admin-status', id] }),
    qc.invalidateQueries({ queryKey: ['election-actions'] }),
    qc.invalidateQueries({ queryKey: ['election-requests', id] }),
    qc.invalidateQueries({ queryKey: ['electorate', id] }),
    qc.invalidateQueries({ queryKey: ['participation', id] }),
    qc.invalidateQueries({ queryKey: ['participants', id] }),
    qc.invalidateQueries({ queryKey: ['participant-summary', id] }),
    qc.invalidateQueries({ queryKey: ['result', id] }),
    qc.invalidateQueries({ queryKey: ['turnout', id] }),
    qc.invalidateQueries({ queryKey: ['audit'] }),
  ]);

/**
 * 확정, 연장, 조기 종료, 취소, 미개표 종결, 강제 개표, 무효 처리, 선거인 제외, 참여 현황 열람 요청.
 * 응답의 action 이 있으면 다른 사람의 승인을 기다리는 중이다.
 */
export function useLifecycleAction(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ActionInput): Promise<ActionResponse> => {
      const body =
        'reason' in input && input.reason !== undefined
          ? { ...input, reason: input.reason.trim() }
          : input;
      if (!body.reason) {
        if (body.kind !== 'EARLY_CLOSE' && body.kind !== 'FREEZE')
          throw new Error('이유를 적어 주세요.');
        delete body.reason;
      }
      return client.run(id, body);
    },
    onSettled: () => invalidateElection(qc, id),
  });
}

// ── 선거인 명부 ──

export const ELECTORATE_PAGE = 50;

/** 선거인 명부 한 쪽. 검색어는 학번이나 이름의 일부다. */
export function useElectorate(id: string, query: ListQuery, enabled = true) {
  return useQuery({
    queryKey: ['electorate', id, query.q ?? '', query.offset ?? 0],
    queryFn: () => client.electorate(id, { ...query, limit: ELECTORATE_PAGE }),
    enabled,
    retry,
    placeholderData: keepPreviousData,
  });
}

/** 투표 시작 전 명부 수정. 응답의 action 이 있으면 다른 관리자의 승인을 기다리는 중이다. */
export function useElectorateChange(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ElectorateChangeInput) => {
      const reason = input.reason?.trim();
      const body = { ...input, ...(reason ? { reason } : {}) };
      if (!reason) delete body.reason;
      return client.changeElectorate(id, body);
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['electorate', id] }),
        invalidateElection(qc, id),
      ]),
  });
}

/** 지우기 전에 받는 확인: 선거 제목을 그대로 적었는지 */
export const titleMatches = (typed: string, title: string) => typed.trim() === title.trim();

// ── 참여 현황 ──

/** 투표가 끝난 뒤에만 참여 현황을 보기로 한 선거이고 아직 투표 중인지. 서버의 VOTER_LIST_AFTER_CLOSE 와 같은 조건이다 */
export const participationHeld = (e: {
  status: string;
  rules?: { voterList?: { whileOpen?: boolean } };
}) => e.status === 'OPEN' && e.rules?.voterList?.whileOpen === false;

/**
 * 참여 현황에서 쓰는 말. 비밀투표에서 서버가 아는 것은 투표권을 내준 사실뿐이라 "투표했다"고 쓰지 않는다.
 * 기명투표는 표를 낸 사실을 그대로 안다.
 */
export function participationWords(basis: ParticipationBasis) {
  return basis === 'BALLOT_CAST'
    ? {
        done: '투표한 사람',
        pending: '아직 투표하지 않은 사람',
        doneShort: '투표함',
        pendingShort: '아직',
        note: '기명투표라서 표를 낸 사람이 그대로 기록돼요.',
      }
    : {
        done: '투표권을 받은 사람',
        pending: '아직 받지 않은 사람',
        doneShort: '받음',
        pendingShort: '아직',
        note: '투표권을 받았다면 보통 투표한 것이지만, 이 시스템은 사람과 표를 이어 볼 수 없어서 실제로 표를 냈는지와 무엇을 골랐는지는 알 수 없어요.',
      };
}

/** 참여 현황 한 쪽. 볼 때마다 감사 기록에 남으므로 화면에서 열었을 때만 부른다. */
export function useParticipation(
  id: string,
  query: ListQuery & { filter: ParticipationFilter },
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['participation', id, query.filter, query.q ?? '', query.offset ?? 0],
    queryFn: () => client.participation(id, { ...query, limit: ELECTORATE_PAGE }),
    enabled,
    retry,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

/** 승인을 받아야 볼 수 있는 선거에서 아직 승인받지 않았을 때의 오류인지 */
export const needsParticipationApproval = (e: unknown) =>
  isHttpError(e) && e.code === 'APPROVAL_REQUIRED';

/** 스프레드시트가 수식으로 읽지 않게 하고, 쉼표와 따옴표가 든 값은 감싼다 */
const csvCell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

export function participationCsv(rows: ParticipationRow[], basis: ParticipationBasis): string {
  const words = participationWords(basis);
  const head = ['학번', '이름', '분류', basis === 'BALLOT_CAST' ? '투표' : '투표권', '비고'];
  const lines = rows.map((r) =>
    [
      r.studentId,
      r.name,
      r.category ?? '',
      r.done ? words.doneShort : words.pendingShort,
      r.excluded ? '제외됨' : '',
    ]
      .map(csvCell)
      .join(','),
  );
  return [head.join(','), ...lines].join('\n');
}

/** 조건에 맞는 선거인 전부를 받아 파일로 저장한다. 내보낼 때마다 감사 기록에 남는다. */
export function useParticipationExport(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (filter: ParticipationFilter) => {
      const res = await client.exportParticipation(id, filter);
      downloadText(
        `gpyo-participation-${id}-${filter}.csv`,
        `\uFEFF${participationCsv(res.rows, res.basis)}`,
        'text/csv;charset=utf-8',
      );
      return res.rows.length;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['audit'] }),
  });
}

// ── 명부 없는 선거의 참여자 ──

/** 참여자 목록 한 쪽. 볼 때마다 감사 기록에 남으므로 화면에서 열었을 때만 부른다. */
export function useParticipants(
  id: string,
  query: ListQuery & { filter: ParticipantFilter },
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['participants', id, query.filter, query.q ?? '', query.offset ?? 0],
    queryFn: () => client.participants(id, { ...query, limit: ELECTORATE_PAGE }),
    enabled,
    retry,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

/** 고른 명단에 없는 참여자를 찾는다. 아무것도 바꾸지 않는다. */
export function useCompareParticipants(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { groupVersionId: string; categoryFilter?: string }) => {
      const categoryFilter = input.categoryFilter?.trim();
      return client.compareParticipants(id, {
        groupVersionId: input.groupVersionId,
        ...(categoryFilter ? { categoryFilter } : {}),
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['audit'] }),
  });
}

/** 무효 처리와 되돌리기. 응답의 action 이 있으면 다른 관리자의 승인을 기다리는 중이다. */
export function useMarkParticipants(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: MarkParticipantsInput) => {
      const reason = input.reason?.trim();
      if (input.invalid && !reason) throw new Error('무효로 처리하는 이유를 적어 주세요.');
      if (input.entryIds.length === 0) throw new Error('참여자를 한 명 이상 골라 주세요.');
      return client.markParticipants(id, {
        entryIds: input.entryIds,
        invalid: input.invalid,
        ...(reason ? { reason } : {}),
        ...(input.groupVersionId ? { groupVersionId: input.groupVersionId } : {}),
      });
    },
    onSettled: () => invalidateElection(qc, id),
  });
}

/** 지금 무효 처리를 할 수 없는 이유를 읽는 말로 */
export function markBlockedMessage(code: string | null): string | null {
  switch (code) {
    case null:
      return null;
    case 'ELECTION_NOT_CLOSED':
      return '투표가 끝난 뒤부터 무효로 처리할 수 있어요. 지금은 보기만 할 수 있어요.';
    case 'ALREADY_PUBLISHED':
      return '결과를 공표한 뒤에는 무효 처리를 바꿀 수 없어요.';
    case 'ELECTION_ENDED':
      return '끝난 선거라서 무효 처리를 바꿀 수 없어요.';
    case 'FORBIDDEN':
      return '무효 처리는 자격을 심사할 수 있는 관리자가 해요.';
    default:
      return '지금은 무효 처리를 바꿀 수 없어요.';
  }
}

// ── 다자 승인 ──

/** 이 선거의 승인 요청 */
export function useElectionActions(id: string, enabled = true) {
  return useQuery({
    queryKey: ['election-actions', id],
    queryFn: () => client.actions(id),
    enabled,
    retry,
    refetchInterval: 60_000,
  });
}

/** 내가 승인할 수 있는 모든 선거의 요청과 내가 발의한 요청 */
export function useActionInbox() {
  return useQuery({
    queryKey: ['election-actions', 'inbox'],
    queryFn: client.inbox,
    retry,
    refetchInterval: 60_000,
  });
}

/** 수동 승인 화면에서 처리를 기다리는 일의 수: 심사할 이의신청과 승인을 기다리는 요청. 볼 권한이 없으면 0 */
export function useApprovalsWaiting(): number {
  const reviews = useReviewInbox();
  const actions = useActionInbox();
  return (
    groupByElection(reviews.data ?? []).reduce((n, g) => n + g.pending.length, 0) +
    (actions.data ?? []).filter((a) => a.status === 'PENDING').length
  );
}

export type ActionDecision =
  | { action: PendingAction; decision: 'approve'; note: string }
  | { action: PendingAction; decision: 'reject'; note: string }
  | { action: PendingAction; decision: 'withdraw' };

/** 승인, 반려, 거두기. 마지막 승인이면 그 자리에서 실행된다. */
export function useDecideAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: ActionDecision) => {
      const { id, electionId } = d.action;
      if (d.decision === 'withdraw') return client.withdraw(electionId, id);
      const note = d.note.trim();
      if (d.decision === 'reject') {
        if (!note) throw new Error('반려하는 이유를 적어 주세요.');
        return client.reject(electionId, id, note);
      }
      return client.approve(electionId, id, note);
    },
    onSettled: (_data, _error, d) => invalidateElection(qc, d.action.electionId),
  });
}

// ── 이 선거의 이의신청 ──

export function useElectionRequests(id: string, enabled = true) {
  return useQuery({
    queryKey: ['election-requests', id],
    queryFn: () => client.requests(id),
    enabled,
    retry,
    refetchInterval: 60_000,
  });
}

// ── 기명투표의 표 ──

/** 누가 무엇을 골랐는지. 볼 때마다 감사 기록에 남으므로 누를 때만 부른다. */
export function useOpenBallots(id: string) {
  return useMutation({ mutationFn: () => client.openBallots(id) });
}

// ── 이 선거의 권한 ──

const roleLabels: Record<ElectionRole, { label: string; does: string }> = {
  ELECTION_ADMIN: {
    label: '선거 관리자',
    does: '이 선거의 설정, 확정, 진행, 개표와 공표를 맡아요.',
  },
  ELIGIBILITY_REVIEWER: {
    label: '자격 심사자',
    does: '이 선거의 이의신청을 심사하고 명부를 봐요.',
  },
  OBSERVER: { label: '참관인', does: '이 선거의 투표율과 감사 기록을 봐요.' },
  AUDITOR: { label: '감사', does: '이 선거의 투표율, 감사 기록, 명부를 봐요.' },
};
export const electionRoleLabel = (role: string | null) =>
  (role && roleLabels[role as ElectionRole]?.label) || role || '';
export const electionRoleDoes = (role: ElectionRole) => roleLabels[role].does;

export function useElectionGrants(id: string, enabled = true) {
  return useQuery({
    queryKey: ['grants', 'ELECTION', id],
    queryFn: () => client.grants(id),
    enabled,
    retry,
  });
}

export type ElectionGrantDraft = { who: string; role: ElectionRole };

/** 입력이 학번인지 이메일인지. 둘 다 아니면 null */
export function lookupOf(who: string): { by: 'studentId' | 'email'; value: string } | null {
  const value = who.trim();
  if (/^\d{8}$/.test(value)) return { by: 'studentId', value };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { by: 'email', value };
  return null;
}

/** 학번이나 이메일로 사람을 찾아 이 선거의 역할을 준다. */
export function useGiveElectionGrant(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (draft: ElectionGrantDraft): Promise<GrantItem & { name: string }> => {
      const lookup = lookupOf(draft.who);
      if (!lookup) throw new Error('학번 8자리나 이메일 주소를 적어 주세요.');
      const found: UserRef[] =
        lookup.by === 'studentId'
          ? await client.findByStudentId(lookup.value)
          : await client.findByEmail(lookup.value);
      if (found.length === 0)
        throw new Error(
          `${lookup.value}: 찾지 못했어요. 한 번 이상 로그인한 사람에게만 줄 수 있어요.`,
        );
      if (found.length > 1) throw new Error(`${lookup.value}: 같은 계정이 여러 개예요.`);
      const grant = await client.give(id, { userId: found[0].id, role: draft.role });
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
