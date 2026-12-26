import { Link, Navigate, useNavigate } from '@tanstack/react-router';

import {
  BackLink,
  BottomCta,
  Button,
  InfoRow,
  Notice,
  PageLead,
  PageTitle,
  VoterShell,
  buttonClass,
} from '@/common/components';
import { errorMessage, isHttpError } from '@/common/lib';
import { formatDeadline, formatReceipt } from '@/common/utils';
import {
  OPEN_BALLOT_NOTICE,
  choiceLabel,
  isAbstain,
  isOpenBallot,
  useBallotAudit,
  useBallotDraft,
  useCastOpenBallot,
  useElection,
  useSubmitBallot,
} from '@/features/election/viewmodels';

import { QueryState, RankedPickSummary } from '../components';

export function ConfirmPage({ id }: ConfirmPage.Props) {
  const navigate = useNavigate();
  const query = useElection(id);
  const detail = query.data;
  const draft = useBallotDraft(id);
  const { audit, open, save } = useBallotAudit(detail);
  const secret = useSubmitBallot(detail);
  const named = useCastOpenBallot(detail);
  const openBallot = isOpenBallot(detail);
  const submit = openBallot ? named : secret;

  if (!detail) return <QueryState loading={query.isPending} error={query.error} />;
  // 고른 내용은 메모리에만 있다. 새로 고쳤으면 다시 고른다.
  const ready = openBallot
    ? draft.choices.length > 0 && draft.choices.every((c) => c !== null)
    : !!draft.prepared;
  if (!ready && !submit.isSuccess && !submit.isPending)
    return <Navigate to="/elections/$id/vote" params={{ id }} replace />;

  const { election } = detail;
  const choices = openBallot ? (draft.choices as number[]) : (draft.prepared?.choices ?? []);
  const used = isHttpError(submit.error, 409);
  // 지금 만들어 둔 표의 검증 코드. 열어 볼지 낼지 고르기 전에 보여 준다.
  const shown = draft.prepared?.receipt ?? null;

  return (
    <VoterShell as="main">
      <BackLink to="/elections/$id/vote" params={{ id }} />
      <PageTitle className="mt-2">이대로 제출할까요?</PageTitle>
      <PageLead>
        {election.allowRevote
          ? '마감 전까지 다시 제출할 수 있어요.'
          : '제출한 뒤에는 바꿀 수 없어요.'}
      </PageLead>

      <div className="bg-bg mt-7 flex flex-col gap-[18px] rounded-[20px] px-5 py-[22px]">
        <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
          {election.title}
        </span>
        {election.contests.map((contest, k) => {
          const pick = choices[k];
          if (typeof pick !== 'number')
            return (
              <RankedPickSummary
                key={k}
                options={contest.options}
                ranking={pick ?? []}
                title={election.contests.length > 1 ? contest.title || `문항 ${k + 1}` : undefined}
              />
            );
          const label = contest.options[pick] ?? '';
          return (
            <div key={k} className="flex items-center gap-3.5">
              {!isAbstain(label) && (
                <span className="bg-accent flex size-[52px] shrink-0 items-center justify-center rounded-[14px] text-[22px] font-bold text-white">
                  {pick + 1}
                </span>
              )}
              <div className="flex min-w-0 flex-col gap-[5px]">
                <span className="text-[22px] leading-7 font-bold tracking-[-0.3px]">{label}</span>
                {election.contests.length > 1 && (
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    {contest.title || `문항 ${k + 1}`}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex flex-col gap-4 px-1">
        <InfoRow label="방식">{openBallot ? '기명투표' : '비밀투표'}</InfoRow>
        <InfoRow label="마감">{formatDeadline(detail.closesAt)}</InfoRow>
        <InfoRow label="제출 후 수정">{election.allowRevote ? '가능' : '불가'}</InfoRow>
      </div>

      {!openBallot && shown && (
        <div className="bg-bg mt-5 flex flex-col gap-2 rounded-[14px] px-4 py-3.5">
          <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
            이 표의 검증 코드
          </span>
          <span className="text-[15px] leading-[22px] font-semibold tracking-[0.5px] break-all select-all">
            {formatReceipt(shown)}
          </span>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            표는 이미 만들어 두었어요. 열어 보든 제출하든 바로 이 코드의 표예요. 누르기 전에 앞 여덟
            글자라도 적어 두고, 열어 본 내용이나 제출한 뒤에 받는 코드와 같은지 견줘 주세요.
          </span>
        </div>
      )}

      {openBallot ? (
        <Notice tone="warning" className="mt-5">
          {OPEN_BALLOT_NOTICE}
        </Notice>
      ) : audit ? (
        <div className="mt-5 flex flex-col gap-3">
          <Notice tone={audit.ok ? 'positive' : 'negative'}>
            {audit.ok
              ? '열어 본 표는 고른 그대로 암호화돼 있었어요. 그 표는 버리고 새 표를 만들었어요. 새 표의 검증 코드는 위에 있어요.'
              : '열어 본 표가 고른 내용과 달라요. 제출하지 말고 관리자에게 알려 주세요.'}
          </Notice>
          <details className="bg-bg rounded-[14px] px-4 py-3 text-[13px] leading-[18px]">
            <summary className="cursor-pointer text-[15px] leading-[22px] font-semibold">
              열어 본 내용
            </summary>
            <dl className="m-0 mt-3 flex flex-col gap-2">
              <dt className="text-ink-2 font-semibold">표에 담겨 있던 선택</dt>
              <dd className="m-0">
                {audit.record.choices
                  .map((c, k) => choiceLabel(election.contests[k]?.options ?? [], c))
                  .join(' / ')}
              </dd>
              <dt className="text-ink-2 font-semibold">버린 표의 검증 코드</dt>
              <dd className="m-0 break-all">{formatReceipt(audit.receipt)}</dd>
              <dd className="text-ink-2 m-0">
                열어 보기 전에 화면에 있던 코드와 같아야 해요. 저장한 파일에도 들어 있어요.
              </dd>
              <dt className="text-ink-2 font-semibold">암호화에 쓴 난수</dt>
              <dd className="m-0 font-mono break-all">
                {audit.record.opening.map((row) => row.join(' ')).join(' / ')}
              </dd>
            </dl>
          </details>
          <Button variant="secondary" size="sm" onClick={save}>
            파일로 저장해 따로 확인하기
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={open}
          disabled={!draft.prepared || submit.isPending}
          className="text-accent mt-3 h-11 self-start border-0 bg-transparent p-0 text-[15px] font-semibold"
        >
          표 열어 보기
        </button>
      )}

      <BottomCta>
        {submit.isError && (
          <Notice tone="negative">
            {used
              ? openBallot
                ? '이미 투표했어요.'
                : '이 투표권으로는 이미 투표했어요.'
              : errorMessage(submit.error)}
          </Notice>
        )}
        <div className="flex gap-2.5">
          <Link
            to="/elections/$id/vote"
            params={{ id }}
            className={buttonClass({ variant: 'secondary', className: 'flex-1' })}
          >
            다시 고르기
          </Link>
          <Button
            className="flex-[1.4]"
            disabled={submit.isPending || !ready || audit?.ok === false}
            onClick={() => {
              const onSuccess = () =>
                navigate({ to: '/elections/$id/done', params: { id }, replace: true });
              if (openBallot) named.mutate(undefined, { onSuccess });
              else if (shown) secret.mutate(shown, { onSuccess });
            }}
          >
            {submit.isPending ? '제출하는 중' : '제출하기'}
          </Button>
        </div>
      </BottomCta>
    </VoterShell>
  );
}

export namespace ConfirmPage {
  export type Props = { id: string };
}
