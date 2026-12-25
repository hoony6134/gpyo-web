import { type FormEvent, type ReactNode, useState } from 'react';

import { Link } from '@tanstack/react-router';

import {
  BackLink,
  BottomCta,
  Button,
  CenterState,
  InfoRow,
  Notice,
  PageLead,
  PageTitle,
  TextArea,
  VoterShell,
  buttonClass,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { cn, formatDateTime, formatDeadline, maskStudentId } from '@/common/utils';
import {
  type EligibilityRequest,
  type EligibilityRequestKind,
  REQUEST_REASON_MAX,
  accessDenial,
  blockedMessage,
  requestKinds,
  useEligibilityState,
  useFileEligibilityRequest,
} from '@/features/election/viewmodels';

const kindLabel = (kind: string) => requestKinds.find((k) => k.kind === kind)?.label ?? '기타';

/** 내가 낸 신청을 그대로 보여 준다. */
function RequestSummary({ request }: { request: EligibilityRequest }) {
  return (
    <div className="bg-bg mt-3 flex flex-col gap-3.5 rounded-[18px] px-5 py-4">
      <InfoRow label="보낸 때">{formatDateTime(request.createdAt)}</InfoRow>
      <InfoRow label="상황">{kindLabel(request.kind)}</InfoRow>
      <div className="flex flex-col gap-1.5 text-[15px] leading-[22px]">
        <span className="text-ink-2">내용</span>
        <p className="m-0 font-semibold break-words whitespace-pre-wrap">{request.reason}</p>
      </div>
    </div>
  );
}

function Heading({ image, title, lead }: { image: string; title: ReactNode; lead: ReactNode }) {
  return (
    <>
      <img src={image} alt="" width={72} height={72} className="mt-1 -ml-1 block" />
      <PageTitle className="mt-2">{title}</PageTitle>
      <PageLead>{lead}</PageLead>
    </>
  );
}

export function NotEligiblePage({ id, studentId }: NotEligiblePage.Props) {
  const state = useEligibilityState(id);
  const file = useFileEligibilityRequest(id);
  const [kind, setKind] = useState<EligibilityRequestKind>(requestKinds[0].kind);
  const [reason, setReason] = useState('');

  const denial = state.isError ? accessDenial(state.error, true) : null;
  if (!state.data)
    return (
      <VoterShell as="main">
        <BackLink to="/" />
        {denial ? (
          // 선거인에게만 공개한 선거는 명부에 없는 사람에게 보이지 않아서 신청도 받지 않는다
          <CenterState
            title={denial.title}
            description={`${denial.description} 이런 선거는 명부에 넣어 달라는 신청을 받지 않아요.`}
          />
        ) : state.isError ? (
          <CenterState
            title="신청 상태를 불러오지 못했어요"
            description={errorMessage(state.error)}
            action={
              <Button variant="secondary" size="sm" onClick={() => void state.refetch()}>
                다시 시도
              </Button>
            }
          />
        ) : (
          <CenterState loading description="신청 상태를 확인하고 있어요." />
        )}
      </VoterShell>
    );

  const { request, eligible, canRequest, blockedBy, deadline, electionTitle } = state.data;
  const blocked = blockedMessage(blockedBy);
  const info = (
    <div className="bg-bg mt-5 flex flex-col gap-3.5 rounded-[18px] px-5 py-4">
      <InfoRow label="선거">{electionTitle ?? '—'}</InfoRow>
      <InfoRow label="확인한 학번">{maskStudentId(studentId)}</InfoRow>
    </div>
  );
  const voteLink = (
    <Link to="/elections/$id" params={{ id }} className={buttonClass({ block: true })}>
      투표하러 가기
    </Link>
  );

  // 승인됐거나, 처음부터 명부에 있던 사람
  if (eligible)
    return (
      <VoterShell as="main">
        <BackLink to="/" />
        {request?.status === 'APPROVED' ? (
          <Heading
            image="/img/clay_check.svg"
            title={
              <>
                이의신청이
                <br />
                승인됐어요
              </>
            }
            lead="선거인 명부에 추가됐어요. 이제 투표할 수 있어요."
          />
        ) : (
          <Heading
            image="/img/clay_check.svg"
            title={
              <>
                선거인 명부에
                <br />
                있어요
              </>
            }
            lead="이의신청 없이 바로 투표할 수 있어요."
          />
        )}
        {info}
        {request?.status === 'APPROVED' && request.note && (
          <Notice tone="positive" className="mt-4">
            <span className="block text-[13px] leading-[18px] font-medium">
              선거관리위원회가 남긴 말
            </span>
            <span className="break-words whitespace-pre-wrap">{request.note}</span>
          </Notice>
        )}
        <BottomCta>{voteLink}</BottomCta>
      </VoterShell>
    );

  if (request?.status === 'PENDING')
    return (
      <VoterShell as="main">
        <BackLink to="/" />
        <Heading
          image="/img/clay_search.svg"
          title={
            <>
              이의신청이
              <br />
              접수됐어요
            </>
          }
          lead="선거관리위원회가 확인하고 있어요. 결과는 이 화면에서 볼 수 있어요."
        />
        {info}
        <RequestSummary request={request} />
        <Notice tone="accent" className="mt-4">
          {formatDeadline(deadline)}까지 승인되면 바로 투표할 수 있어요.
        </Notice>
        <BottomCta>
          <Link to="/" className={buttonClass({ variant: 'secondary', block: true })}>
            홈으로
          </Link>
        </BottomCta>
      </VoterShell>
    );

  // 심사하기 전에 선거가 취소되거나 끝나서 닫힌 신청. 반려가 아니다.
  if (request?.status === 'CLOSED')
    return (
      <VoterShell as="main">
        <BackLink to="/" />
        <Heading
          image="/img/clay_search.svg"
          title={
            <>
              이의신청을
              <br />
              처리하지 않았어요
            </>
          }
          lead="심사하기 전에 선거가 끝나서 신청을 닫았어요. 반려된 것은 아니에요."
        />
        {info}
        <RequestSummary request={request} />
        <BottomCta>
          <Link to="/" className={buttonClass({ variant: 'secondary', block: true })}>
            홈으로
          </Link>
        </BottomCta>
      </VoterShell>
    );

  const rejected = request?.status === 'REJECTED' ? request : null;
  const trimmed = reason.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed || file.isPending) return;
    file.mutate({ reason: trimmed, kind }, { onSuccess: () => setReason('') });
  };

  return (
    <VoterShell as="main">
      <BackLink to="/" />
      {rejected ? (
        <Heading
          image="/img/clay_search.svg"
          title={
            <>
              이의신청이
              <br />
              반려됐어요
            </>
          }
          lead={
            canRequest
              ? '사유를 확인하고, 내용을 고쳐 다시 보낼 수 있어요.'
              : '사유를 확인해 주세요.'
          }
        />
      ) : (
        <Heading
          image="/img/clay_search.svg"
          title={
            <>
              선거인 명부에서
              <br />
              찾을 수 없어요
            </>
          }
          lead="명부가 잘못됐다면 이의신청을 보내 주세요."
        />
      )}
      {info}
      {rejected && (
        <Notice tone="negative" className="mt-4">
          <span className="block text-[13px] leading-[18px] font-medium">반려 사유</span>
          <span className="break-words whitespace-pre-wrap">
            {rejected.note ?? '사유가 적혀 있지 않아요.'}
          </span>
        </Notice>
      )}
      {blocked && (
        <Notice tone="warning" className="mt-4">
          {blocked}
        </Notice>
      )}

      {canRequest ? (
        <form onSubmit={submit} className="flex flex-1 flex-col">
          <span id="why-label" className="mt-5 text-[15px] font-semibold">
            어떤 상황인가요?
          </span>
          <div role="group" aria-labelledby="why-label" className="mt-2.5 flex flex-wrap gap-2">
            {requestKinds.map((k) => (
              <button
                key={k.kind}
                type="button"
                aria-pressed={k.kind === kind}
                onClick={() => setKind(k.kind)}
                className={cn(
                  'h-11 rounded-full border-2 px-3.5 text-sm font-semibold',
                  k.kind === kind
                    ? 'border-accent bg-accent-tint text-accent-strong'
                    : 'border-line-strong text-ink-soft bg-white',
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
          <label htmlFor="request-reason" className="mt-5 text-[15px] font-semibold">
            자세한 내용
          </label>
          <TextArea
            id="request-reason"
            rows={4}
            required
            maxLength={REQUEST_REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="예: 1월 5일에 G하우스로 입사했어요."
            aria-describedby="request-reason-help"
            className="mt-2.5"
          />
          <span
            id="request-reason-help"
            className="text-ink-2 mt-2 flex justify-between gap-3 text-[13px] leading-[18px]"
          >
            <span>선거관리위원회만 볼 수 있어요.</span>
            <span className="shrink-0">
              {reason.length} / {REQUEST_REASON_MAX}
            </span>
          </span>

          <BottomCta>
            {file.isError && <Notice tone="negative">{errorMessage(file.error)}</Notice>}
            <p className="text-ink-2 m-0 text-center text-[13px] leading-[18px]">
              {formatDeadline(deadline)}까지 승인되면 투표할 수 있어요.
            </p>
            <Button type="submit" block disabled={!trimmed || file.isPending}>
              {file.isPending ? '보내는 중' : rejected ? '다시 보내기' : '이의신청 보내기'}
            </Button>
          </BottomCta>
        </form>
      ) : (
        <BottomCta>
          <Link to="/" className={buttonClass({ variant: 'secondary', block: true })}>
            홈으로
          </Link>
        </BottomCta>
      )}
    </VoterShell>
  );
}

export namespace NotEligiblePage {
  export type Props = { id: string; studentId?: string | null };
}
