import { useState } from 'react';

import { Link } from '@tanstack/react-router';

import { Button, ConfirmDialog, Notice, Pill, TextArea } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime, formatShort } from '@/common/utils';
import {
  ACTION_REASON_MAX,
  type PendingAction,
  actionNote,
  actionTitle,
  actionStatusBadge,
  changeSummary,
  type useDecideAction,
} from '@/features/admin/viewmodels';

type Draft = { approve: boolean; note: string };

function ActionRow({ action, decide, showElection }: ActionRow.Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [asking, setAsking] = useState<'approve' | 'withdraw' | null>(null);
  const badge = actionStatusBadge(action.status);
  const pending = action.status === 'PENDING';
  const busy = decide.isPending && decide.variables?.action.id === action.id;
  const failed = decide.isError && decide.variables?.action.id === action.id;
  const left = action.requiredApprovals - action.approvalCount;
  const noteId = `action-note-${action.id}`;

  return (
    <li className="border-line flex flex-col gap-3 border-b py-5 last:border-b-0 last:pb-1">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[15px] font-bold break-words">{actionTitle(action)}</span>
          {showElection && (
            <Link
              to="/admin/elections/$id"
              params={{ id: action.electionId }}
              className="text-accent text-sm font-semibold break-words no-underline"
            >
              {action.electionTitle}
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={badge.tone}>{badge.label}</Pill>
          <Pill>
            승인 {action.approvalCount} / {action.requiredApprovals}
          </Pill>
        </div>
      </div>
      {changeSummary(action.change) && (
        <span className="text-sm break-words">{changeSummary(action.change)}</span>
      )}
      {action.closesAt && (
        <span className="text-sm">새 종료 시각은 {formatDateTime(action.closesAt)}이에요.</span>
      )}
      {actionNote(action) && (
        <span className="text-ink-2 text-[13px] leading-[18px]">{actionNote(action)}</span>
      )}
      {action.reason && (
        <p className="bg-bg m-0 rounded-xl px-4 py-3 text-[15px] leading-[22px] break-words whitespace-pre-wrap">
          {action.reason}
        </p>
      )}
      <span className="text-ink-2 text-[13px] leading-[18px]">
        {action.proposerName}님이 {formatShort(action.createdAt)}에 요청했어요.
        {pending && action.expiresAt
          ? ` ${formatDateTime(action.expiresAt)}까지 승인이 차지 않으면 없던 일이 돼요.`
          : ''}
      </span>
      {action.approvals.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {action.approvals.map((a) => (
            <li key={a.approverId} className="text-ink-2 text-[13px] leading-[18px] break-words">
              {a.approverName}님이 {formatShort(a.at)}에 {a.approve ? '승인' : '반려'}했어요.
              {a.note ? ` "${a.note}"` : ''}
            </li>
          ))}
        </ul>
      )}

      {failed && <Notice tone="negative">{errorMessage(decide.error)}</Notice>}

      {pending && action.mine && (
        <div className="flex flex-col gap-2.5">
          <span className="text-ink-2 text-sm">
            내가 낸 요청이에요. 다른 관리자 {left}명이 더 승인하면 실행돼요.
          </span>
          <Button
            size="sm"
            variant="secondary"
            className="self-start"
            disabled={busy}
            onClick={() => setAsking('withdraw')}
          >
            요청 거두기
          </Button>
        </div>
      )}

      {pending && action.canDecide && !draft && (
        <div className="flex flex-wrap gap-2.5">
          <Button size="sm" onClick={() => setDraft({ approve: true, note: '' })}>
            승인
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setDraft({ approve: false, note: '' })}
          >
            반려
          </Button>
        </div>
      )}

      {pending && action.canDecide && draft && (
        <div className="flex flex-col gap-2.5">
          <label htmlFor={noteId} className="text-sm font-semibold">
            {draft.approve ? '승인하면서 남길 말 (선택)' : '반려하는 이유'}
          </label>
          <TextArea
            id={noteId}
            rows={2}
            maxLength={ACTION_REASON_MAX}
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            className="bg-surface border-line-strong border"
          />
          <span className="text-ink-2 text-[13px] leading-[18px]">
            {draft.approve
              ? left <= 1
                ? '내가 승인하면 필요한 수가 차서 바로 실행돼요.'
                : `내가 승인한 뒤에도 ${left - 1}명이 더 승인해야 실행돼요.`
              : '한 사람이라도 반려하면 이 요청은 끝나요.'}
          </span>
          <div className="flex flex-wrap gap-2.5">
            <Button
              size="sm"
              disabled={busy || (!draft.approve && !draft.note.trim())}
              onClick={() =>
                draft.approve
                  ? setAsking('approve')
                  : decide.mutate(
                      { action, decision: 'reject', note: draft.note },
                      { onSuccess: () => setDraft(null) },
                    )
              }
            >
              {busy ? '처리하는 중이에요' : draft.approve ? '승인하기' : '반려하기'}
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDraft(null)}>
              그만두기
            </Button>
          </div>
        </div>
      )}

      {pending && !action.mine && !action.canDecide && (
        <span className="text-ink-2 text-sm">
          {action.approvals.some((a) => a.approve)
            ? '승인이 더 모이기를 기다리고 있어요.'
            : '이 요청을 승인할 권한이 없어요.'}
        </span>
      )}

      {action.status === 'EXECUTED' && action.mine && action.kind === 'EXPORT_VOTER_LIST' && (
        <span className="text-ink-2 text-sm">
          승인이 끝난 때부터 24시간 동안 이 선거의 참여 현황을 볼 수 있어요.
        </span>
      )}

      <ConfirmDialog
        open={asking === 'approve'}
        title={`이 요청을 승인할까요?`}
        description={
          left <= 1
            ? action.change?.op === 'MARK_INVALID' || action.change?.op === 'MARK_VALID'
              ? `승인하면 ${actionTitle(action)} 요청이 바로 실행돼요.`
              : `승인하면 ${actionTitle(action)} 요청이 바로 실행되고 되돌릴 수 없어요.`
            : '승인은 되돌릴 수 없어요. 필요한 수가 차면 그때 실행돼요.'
        }
        confirmLabel="승인하기"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          decide.mutate(
            { action, decision: 'approve', note: draft?.note ?? '' },
            { onSuccess: () => setDraft(null) },
          );
        }}
      />
      <ConfirmDialog
        open={asking === 'withdraw'}
        title="요청을 거둘까요?"
        description="지금까지 모인 승인도 함께 없어져요. 다시 하려면 새로 요청해야 해요."
        confirmLabel="요청 거두기"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          decide.mutate({ action, decision: 'withdraw' });
        }}
      />
    </li>
  );
}

namespace ActionRow {
  export type Props = {
    action: PendingAction;
    decide: ReturnType<typeof useDecideAction>;
    showElection: boolean;
  };
}

/** 다자 승인 요청 목록. 순서는 서버가 준 그대로다(기다리는 것이 먼저). */
export function PendingActionList({
  actions,
  decide,
  showElection = false,
  empty,
}: PendingActionList.Props) {
  if (actions.length === 0) return <span className="text-ink-2 pt-3 text-sm">{empty}</span>;
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {actions.map((action) => (
        <ActionRow key={action.id} action={action} decide={decide} showElection={showElection} />
      ))}
    </ul>
  );
}

export namespace PendingActionList {
  export type Props = {
    actions: PendingAction[];
    decide: ReturnType<typeof useDecideAction>;
    /** 여러 선거의 요청을 한데 보여 줄 때 선거 이름을 붙인다 */
    showElection?: boolean;
    empty: string;
  };
}
