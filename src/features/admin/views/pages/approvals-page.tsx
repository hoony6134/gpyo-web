import { useState } from 'react';

import { Link } from '@tanstack/react-router';

import { AdminHeader, Card, Notice, Pill, SectionTitle, Skeleton } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime } from '@/common/utils';
import {
  type ReviewGroup,
  groupByElection,
  useActionInbox,
  useDecideAction,
  useReviewDecision,
  useReviewInbox,
} from '@/features/admin/viewmodels';
import { type ElectionStatus, statusBadge } from '@/features/election';

import {
  DecidedRow,
  PendingActionList,
  PendingRow,
  type ReviewDraft as Draft,
} from '../components';

function ElectionCard({ group, draft, setDraft, decide }: ElectionCard.Props) {
  const badge = statusBadge(group.status as ElectionStatus);
  const open = group.status === 'OPEN' || group.status === 'FROZEN';
  return (
    <Card tone="admin" as="section" className="flex flex-col gap-1">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <SectionTitle>
            <Link
              to="/admin/elections/$id"
              params={{ id: group.electionId }}
              className="text-ink no-underline"
            >
              {group.title}
            </Link>
          </SectionTitle>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            {open
              ? `${formatDateTime(group.closesAt)}에 투표가 끝나요. 그 전까지만 승인할 수 있어요.`
              : `${formatDateTime(group.closesAt)}에 투표가 끝났어요. 이제 승인할 수 없어요.`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={badge.tone}>{badge.label}</Pill>
          <Pill tone={group.pending.length ? 'warning' : 'neutral'}>
            대기 {group.pending.length}건
          </Pill>
        </div>
      </div>

      {group.pending.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0">
          {group.pending.map((item) => (
            <PendingRow
              key={item.id}
              item={item}
              draft={draft}
              setDraft={setDraft}
              decide={decide}
            />
          ))}
        </ul>
      )}
      {group.decided.length > 0 && (
        <>
          <h3 className="text-ink-2 m-0 mt-4 text-[13px] font-semibold">최근에 처리한 신청</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {group.decided.map((item) => (
              <DecidedRow key={item.id} item={item} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

namespace ElectionCard {
  export type Props = Omit<PendingRow.Props, 'item'> & { group: ReviewGroup };
}

/** 수동 승인: 명부에 넣어 달라는 이의신청을 선거별로 심사한다. */
export function ApprovalReviewPage() {
  const inbox = useReviewInbox();
  const decide = useReviewDecision();
  const [draft, setDraft] = useState<Draft | null>(null);
  const groups = groupByElection(inbox.data ?? []);
  const waiting = groups.reduce((n, g) => n + g.pending.length, 0);
  const actions = useActionInbox();
  const decideAction = useDecideAction();
  const actionsWaiting = (actions.data ?? []).filter((a) => a.status === 'PENDING').length;

  return (
    <>
      <AdminHeader
        title="수동 승인"
        actions={
          inbox.data && (
            <Pill tone={waiting ? 'warning' : 'neutral'}>
              {waiting ? `대기 ${waiting}건` : '대기 없음'}
            </Pill>
          )
        }
      />
      <p className="text-ink-2 m-0 text-sm leading-5">
        선거인 명부에 없는 사람이 보낸 이의신청이 모든 선거에서 모여요. 승인하면 그 선거의 명부에만
        추가되고, 처리한 내용은 감사 로그에 남아요. 선거 하나만 보려면 그 선거의 관리 화면에서
        심사할 수 있어요.
      </p>
      {inbox.isError && <Notice tone="negative">{errorMessage(inbox.error)}</Notice>}
      {inbox.isPending && (
        <Card tone="admin" className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-5 w-2/5" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </Card>
      )}
      {inbox.data && groups.length === 0 && (
        <Card tone="admin" className="flex flex-col gap-1.5">
          <SectionTitle>기다리는 이의신청이 없어요</SectionTitle>
          <span className="text-ink-2 text-sm leading-5">
            새 신청이 들어오면 여기에 선거별로 모여요.
          </span>
        </Card>
      )}
      {groups.map((group) => (
        <ElectionCard
          key={group.electionId}
          group={group}
          draft={draft}
          setDraft={setDraft}
          decide={decide}
        />
      ))}

      <Card tone="admin" as="section" className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>다른 관리자의 승인이 필요한 일</SectionTitle>
          {actions.data && (
            <Pill tone={actionsWaiting ? 'warning' : 'neutral'}>
              {actionsWaiting ? `대기 ${actionsWaiting}건` : '대기 없음'}
            </Pill>
          )}
        </div>
        <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
          연장, 조기 종료, 취소처럼 여러 사람이 승인해야 실행되는 요청이에요. 내가 승인할 수 있는
          요청과 내가 낸 요청이 모든 선거에서 모여요. 선거마다 따로 보려면 그 선거의 관리 화면을
          열어 주세요.
        </p>
        {actions.isError && <Notice tone="negative">{errorMessage(actions.error)}</Notice>}
        {actions.isPending && <Skeleton className="mt-3 h-5 w-3/5" />}
        {actions.data && (
          <PendingActionList
            actions={actions.data}
            decide={decideAction}
            showElection
            empty="기다리는 요청이 없어요."
          />
        )}
      </Card>
    </>
  );
}
