import { Button, Notice, Pill, TextArea } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatShort } from '@/common/utils';
import {
  NOTE_MAX,
  type ReviewItem,
  requestKindLabel,
  type useReviewDecision,
} from '@/features/admin/viewmodels';

/** 지금 열어 둔 심사 입력 */
export type ReviewDraft = { id: string; approve: boolean; note: string };

function Applicant({ item }: { item: ReviewItem }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
      <span className="text-[15px] font-bold break-words">{item.applicant.name}</span>
      <span className="text-ink-2 text-sm">{item.applicant.studentId ?? '학번 없음'}</span>
      <Pill>{requestKindLabel(item.kind)}</Pill>
    </div>
  );
}

/** 대기 중인 이의신청 한 건. 승인자 수가 여럿인 선거에서는 모인 승인 수를 함께 보여 준다. */
export function PendingRow({ item, draft, setDraft, decide }: PendingRow.Props) {
  const open = draft?.id === item.id ? draft : null;
  const busy = decide.isPending && decide.variables?.item.id === item.id;
  const failed = decide.isError && decide.variables?.item.id === item.id;
  const noteId = `note-${item.id}`;
  const required = item.requiredApprovals ?? 1;
  const many = required > 1;
  // 내 승인으로 필요한 수가 차는지
  const last = (item.approvals ?? 0) + 1 >= required;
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

      {many && (
        <span className="text-ink-2 text-[13px] leading-[18px]">
          심사자 {required}명이 승인해야 명부에 들어가요. 지금까지 {item.approvals ?? 0}명이
          승인했어요.
        </span>
      )}
      {item.mine ? (
        <span className="text-ink-2 text-sm">내 신청이에요. 다른 심사자가 처리해야 해요.</span>
      ) : item.approvedByMe ? (
        <span className="text-ink-2 text-sm">
          내가 승인했어요. 다른 심사자의 승인을 기다리고 있어요.
        </span>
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
            {!open.approve
              ? '적은 이유는 신청한 사람에게 그대로 보여요.'
              : last
                ? '승인하면 바로 선거인 명부에 추가되고, 선거인 수가 한 명 늘어요. 되돌릴 수 없어요.'
                : '내 승인이 기록돼요. 필요한 수가 차면 그때 명부에 추가돼요. 승인은 되돌릴 수 없어요.'}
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
              {busy
                ? '처리하는 중'
                : !open.approve
                  ? '반려하기'
                  : last
                    ? '승인하고 명부에 추가'
                    : '승인하기'}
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

export namespace PendingRow {
  export type Props = {
    item: ReviewItem;
    draft: ReviewDraft | null;
    setDraft: (d: ReviewDraft | null) => void;
    decide: ReturnType<typeof useReviewDecision>;
  };
}

export function DecidedRow({ item }: { item: ReviewItem }) {
  const approved = item.status === 'APPROVED';
  // 심사하기 전에 선거가 끝나서 닫힌 신청은 반려가 아니다
  const closed = item.status === 'CLOSED';
  return (
    <li className="border-line flex flex-col gap-1.5 border-b py-3.5 last:border-b-0 last:pb-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Applicant item={item} />
        <Pill tone={approved ? 'positive' : closed ? 'neutral' : 'negative'}>
          {approved ? '승인' : closed ? '처리하지 않음' : '반려'}
        </Pill>
      </div>
      {closed && (
        <span className="text-sm leading-5">
          심사하기 전에 선거가 끝나서 처리하지 않고 닫았어요.
        </span>
      )}
      {item.note && (
        <span className="text-sm leading-5 break-words whitespace-pre-wrap">{item.note}</span>
      )}
      <span className="text-ink-2 text-[13px] leading-[18px]">
        {item.decidedAt ? formatShort(item.decidedAt) : '—'}
        {item.decidedBy && `, ${item.decidedBy}`}
      </span>
    </li>
  );
}
