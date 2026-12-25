import { useState } from 'react';

import { Card, Notice, Pill, SectionTitle, Skeleton } from '@/common/components';
import { errorMessage } from '@/common/lib';
import {
  useDecideAction,
  useElectionActions,
  useElectionRequests,
  useReviewDecision,
} from '@/features/admin/viewmodels';

import { PendingActionList } from './pending-actions';
import { DecidedRow, PendingRow, type ReviewDraft } from './review-rows';

/** 이 선거에 들어온 이의신청을 그 자리에서 심사한다. 모든 선거의 신청은 "수동 승인" 메뉴에 모인다. */
export function ElectionRequestsSection({ id }: { id: string }) {
  const requests = useElectionRequests(id);
  const decide = useReviewDecision();
  const [draft, setDraft] = useState<ReviewDraft | null>(null);
  const items = requests.data ?? [];
  const pending = items.filter((x) => x.status === 'PENDING');
  const decided = items.filter((x) => x.status !== 'PENDING');

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>수동 승인</SectionTitle>
        {requests.data && (
          <Pill tone={pending.length ? 'warning' : 'neutral'}>
            {pending.length ? `대기 ${pending.length}건` : '대기 없음'}
          </Pill>
        )}
      </div>
      <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
        선거인 명부에 없는 사람이 이 선거에 보낸 이의신청이에요. 승인하면 이 선거의 명부에만
        추가돼요.
      </p>
      {requests.isError && <Notice tone="negative">{errorMessage(requests.error)}</Notice>}
      {requests.isPending && <Skeleton className="mt-3 h-5 w-3/5" />}
      {requests.data && items.length === 0 && (
        <span className="text-ink-2 pt-3 text-sm">아직 들어온 이의신청이 없어요.</span>
      )}
      {pending.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0">
          {pending.map((item) => (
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
      {decided.length > 0 && (
        <>
          <h3 className="text-ink-2 m-0 mt-4 text-[13px] font-semibold">최근에 처리한 신청</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {decided.map((item) => (
              <DecidedRow key={item.id} item={item} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** 이 선거에서 다른 관리자의 승인을 기다리는 일 (연장, 조기 종료, 취소 등) */
export function ElectionActionsSection({ id }: { id: string }) {
  const actions = useElectionActions(id);
  const decide = useDecideAction();
  const waiting = (actions.data ?? []).filter((a) => a.status === 'PENDING').length;

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>승인이 필요한 일</SectionTitle>
        {actions.data && (
          <Pill tone={waiting ? 'warning' : 'neutral'}>
            {waiting ? `대기 ${waiting}건` : '대기 없음'}
          </Pill>
        )}
      </div>
      <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
        이 선거에서 여러 사람이 승인해야 실행되는 요청이에요. 요청한 사람은 자기 요청을 승인할 수
        없어요.
      </p>
      {actions.isError && <Notice tone="negative">{errorMessage(actions.error)}</Notice>}
      {actions.isPending && <Skeleton className="mt-3 h-5 w-3/5" />}
      {actions.data && (
        <PendingActionList actions={actions.data} decide={decide} empty="기다리는 요청이 없어요." />
      )}
    </Card>
  );
}
