import { useState } from 'react';

import { Link } from '@tanstack/react-router';

import {
  AdminHeader,
  Button,
  Card,
  Notice,
  Pill,
  SectionTitle,
  TextArea,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime, formatShort } from '@/common/utils';
import {
  NOTE_MAX,
  type ReviewGroup,
  type ReviewItem,
  groupByElection,
  requestKindLabel,
  useReviewDecision,
  useReviewInbox,
} from '@/features/admin/viewmodels';
import { type ElectionStatus, statusBadge } from '@/features/election';

type Draft = { id: string; approve: boolean; note: string };

function Applicant({ item }: { item: ReviewItem }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
      <span className="text-[15px] font-bold break-words">{item.applicant.name}</span>
      <span className="text-ink-2 text-sm">{item.applicant.studentId ?? '학번 없음'}</span>
      <Pill>{requestKindLabel(item.kind)}</Pill>
    </div>
  );
}

function PendingRow({ item, draft, setDraft, decide }: PendingRow.Props) {
  const open = draft?.id === item.id ? draft : null;
  const busy = decide.isPending && decide.variables?.item.id === item.id;
  const failed = decide.isError && decide.variables?.item.id === item.id;
  const noteId = `note-${item.id}`;
  const start = (approve: boolean) => {
    decide.reset();
    setDraft({ id: item.id, approve, note: '' });
  };

  return (
    <li className="border-line flex flex-col gap-3 border-b py-5 last:border-b-0 last:pb-1">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <Applicant item={item} />
        <span className="text-ink-2 text-[13px] leading-[26px]">
          {formatShort(item.createdAt)} 신청
        </span>
      </div>
      <p className="bg-bg m-0 rounded-xl px-4 py-3 text-[15px] leading-[22px] break-words whitespace-pre-wrap">
        {item.reason}
      </p>
      <span className="text-ink-2 text-[13px] leading-[18px] break-all">
        {item.applicant.email}
      </span>

      {item.mine ? (
        <span className="text-ink-2 text-sm">내 신청이에요. 다른 심사자가 처리해야 해요.</span>
      ) : open ? (
        <div className="flex flex-col gap-2.5">
          <label htmlFor={noteId} className="text-sm font-semibold">
            {open.approve ? '승인하면서 남길 말 (선택)' : '반려하는 이유'}
          </label>
          <TextArea
            id={noteId}
            rows={2}
            maxLength={NOTE_MAX}
            value={open.note}
            onChange={(e) => setDraft({ ...open, note: e.target.value })}
            placeholder={
              open.approve ? '예: 입사 확인했어요.' : '예: 이 하우스의 거주자 명단에 없어요.'
            }
            className="bg-surface border-line-strong border"
          />
          <span className="text-ink-2 text-[13px] leading-[18px]">
            {open.approve
              ? '승인하면 바로 선거인 명부에 추가되고, 선거인 수가 한 명 늘어요. 되돌릴 수 없어요.'
              : '적은 이유는 신청한 사람에게 그대로 보여요.'}
          </span>
          {failed && <Notice tone="negative">{errorMessage(decide.error)}</Notice>}
          <div className="flex flex-wrap gap-2.5">
            <Button
              size="sm"
              disabled={busy || (!open.approve && !open.note.trim())}
              onClick={() =>
                decide.mutate(
                  { item, approve: open.approve, note: open.note },
                  { onSuccess: () => setDraft(null) },
                )
              }
            >
              {busy ? '처리하는 중' : open.approve ? '승인하고 명부에 추가' : '반려하기'}
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDraft(null)}>
              취소
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {!item.approvable && (
            <span className="text-warning text-sm font-semibold">
              투표가 끝나서 승인할 수 없어요. 반려로 정리해 주세요.
            </span>
          )}
          <div className="flex flex-wrap gap-2.5">
            {item.approvable && (
              <Button size="sm" onClick={() => start(true)}>
                승인
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => start(false)}>
              반려
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

namespace PendingRow {
  export type Props = {
    item: ReviewItem;
    draft: Draft | null;
    setDraft: (d: Draft | null) => void;
    decide: ReturnType<typeof useReviewDecision>;
  };
}

function DecidedRow({ item }: { item: ReviewItem }) {
  const approved = item.status === 'APPROVED';
  return (
    <li className="border-line flex flex-col gap-1.5 border-b py-3.5 last:border-b-0 last:pb-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Applicant item={item} />
        <Pill tone={approved ? 'positive' : 'negative'}>{approved ? '승인' : '반려'}</Pill>
      </div>
      {item.note && (
        <span className="text-sm leading-5 break-words whitespace-pre-wrap">{item.note}</span>
      )}
      <span className="text-ink-2 text-[13px] leading-[18px]">
        {item.decidedAt ? formatShort(item.decidedAt) : '—'}
        {item.decidedBy && ` · ${item.decidedBy}`}
      </span>
    </li>
  );
}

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
        선거인 명부에 없는 사람이 보낸 이의신청이에요. 승인하면 그 선거의 명부에만 추가되고, 처리한
        내용은 감사 로그에 남아요.
      </p>
      {inbox.isError && <Notice tone="negative">{errorMessage(inbox.error)}</Notice>}
      {inbox.isPending && (
        <Card tone="admin">
          <span className="text-ink-2 text-sm">불러오는 중이에요.</span>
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
    </>
  );
}
