import { Link, useNavigate } from '@tanstack/react-router';

import {
  BackLink,
  BottomCta,
  Button,
  Card,
  CheckBadge,
  InfoRow,
  Notice,
  PageTitle,
  Pill,
  VoterShell,
  buttonClass,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import {
  formatDateTime,
  formatNumber,
  formatPct,
  formatPeriod,
  formatRemaining,
} from '@/common/utils';
import {
  TokenUnavailableError,
  hasRankedContest,
  isAbstain,
  materialsOf,
  methodLabel,
  phaseOf,
  quorumPctOf,
  statusBadge,
  useElection,
  useIssueToken,
  useLocalVote,
  useTurnout,
} from '@/features/election/viewmodels';

import { MaterialLinks, OrgName, QueryState, QuorumMeter } from '../components';

export function DetailPage({ id }: DetailPage.Props) {
  const navigate = useNavigate();
  const query = useElection(id);
  const detail = query.data;
  const showProgress =
    !!detail &&
    // 투표권자 전용이면 선거인이 아닌 사람(관리자, 개표 위원)에게는 403 이 온다. 묻지 않는다.
    (detail.turnoutVisibility === 'PUBLIC' ||
      (detail.turnoutVisibility === 'ELECTORATE' && detail.me.eligible)) &&
    detail.rules?.showQuorumProgress !== false;
  const turnoutQuery = useTurnout(id, { enabled: showProgress });
  const local = useLocalVote(id);
  const issue = useIssueToken(detail);

  if (!detail) return <QueryState tone="grouped" loading={query.isPending} error={query.error} />;

  const { election, status, me } = detail;
  const phase = phaseOf(status);
  const badge = statusBadge(status);
  const turnout = turnoutQuery.data?.state === 'ok' ? turnoutQuery.data.turnout : null;
  const quorum = quorumPctOf(detail.rules);
  const ranked = hasRankedContest(detail);

  const start = () =>
    issue.mutate(undefined, {
      onSuccess: () => navigate({ to: '/elections/$id/vote', params: { id } }),
    });

  return (
    <VoterShell tone="grouped" as="main">
      <BackLink to="/" />
      <div className="mt-1 flex items-center gap-2">
        <Pill tone={badge.tone}>{badge.label}</Pill>
        <span className="text-ink-2 text-[13px] leading-[18px]">
          {phase === 'open'
            ? formatRemaining(detail.closesAt)
            : phase === 'upcoming'
              ? `${formatDateTime(detail.opensAt)} 시작`
              : `${formatDateTime(detail.closesAt)} 마감`}
        </span>
      </div>
      <OrgName org={detail.org} className="mt-2.5 text-sm leading-5" />
      <PageTitle className={detail.org ? 'mt-1' : 'mt-2.5'}>{election.title}</PageTitle>

      {turnout && (
        <Card className="mt-5 flex flex-col gap-3.5">
          <div className="flex items-baseline justify-between">
            <span className="text-[15px] font-semibold">투표율</span>
            <span className="text-[22px] font-bold tracking-[-0.3px]">
              {turnout.pct === null ? '—' : formatPct(turnout.pct)}
              {turnout.electorate !== undefined && turnout.voted !== undefined && (
                <span className="text-ink-2 ml-1.5 text-sm font-medium">
                  {formatNumber(turnout.voted)} / {formatNumber(turnout.electorate)}명
                </span>
              )}
            </span>
          </div>
          <QuorumMeter turnout={turnout} size="md" variant="detail" />
        </Card>
      )}

      <Card className={turnout ? 'mt-3 flex flex-col gap-4' : 'mt-5 flex flex-col gap-4'}>
        <InfoRow label="투표 기간">{formatPeriod(detail.opensAt, detail.closesAt)}</InfoRow>
        <InfoRow label="방식">{methodLabel(detail)}</InfoRow>
        {quorum !== null && <InfoRow label="개표 기준">투표율 {formatPct(quorum)} 이상</InfoRow>}
        <InfoRow label="내 선거권">
          {me.eligible ? (
            <span className="text-positive flex items-center justify-end gap-1.5">
              <CheckBadge /> 명부에 있어요
            </span>
          ) : (
            <span className="text-warning">명부에 없어요</span>
          )}
        </InfoRow>
        {me.eligible && (
          <InfoRow label="투표권">
            {me.tokenIssuedAt ? `${formatDateTime(me.tokenIssuedAt)} 발급` : '아직 받지 않았어요'}
          </InfoRow>
        )}
      </Card>

      {election.contests.map((contest, k) => (
        <section key={k}>
          <h2 className="text-ink-2 m-0 mt-6 mb-2.5 text-[15px] font-semibold">
            {election.contests.length > 1 ? contest.title || `문항 ${k + 1}` : '후보'}
          </h2>
          <Card className="px-5 py-1">
            {contest.options
              .map((option, o) => ({ option, o }))
              .filter(({ option }) => !isAbstain(option))
              .map(({ option, o }) => (
                <div
                  key={o}
                  className="border-line flex flex-col gap-3 border-b py-3.5 last:border-b-0"
                >
                  <div className="flex items-center gap-3.5">
                    <span className="bg-chip flex size-10 shrink-0 items-center justify-center rounded-xl text-[17px] font-bold">
                      {o + 1}
                    </span>
                    <span className="min-w-0 flex-1 text-base font-semibold">{option}</span>
                  </div>
                  <MaterialLinks materials={materialsOf(detail, k, o)} />
                </div>
              ))}
          </Card>
        </section>
      ))}

      <BottomCta>
        {issue.isError &&
          (issue.error instanceof TokenUnavailableError ? (
            <Notice tone="warning">
              이미 투표권을 받았는데 이 기기에는 없어요. 투표권을 받은 기기와 브라우저에서 이어서
              투표해 주세요.
            </Notice>
          ) : (
            <Notice tone="negative">{errorMessage(issue.error)}</Notice>
          ))}
        {!me.eligible ? (
          <Link
            to="/elections/$id/not-eligible"
            params={{ id }}
            className={buttonClass({ variant: 'surface', block: true })}
          >
            명부에 없어요
          </Link>
        ) : phase === 'upcoming' ? (
          <Button block disabled>
            {formatDateTime(detail.opensAt)} 시작
          </Button>
        ) : phase === 'published' ? (
          <Link to="/elections/$id/result" params={{ id }} className={buttonClass({ block: true })}>
            결과 보기
          </Link>
        ) : phase === 'counting' ? (
          <Button block disabled>
            개표를 기다리고 있어요
          </Button>
        ) : ranked ? (
          <Button block disabled>
            순위 투표는 준비 중이에요
          </Button>
        ) : local.receipt ? (
          <>
            <Link to="/elections/$id/done" params={{ id }} className={buttonClass({ block: true })}>
              내 검증 코드 보기
            </Link>
            {election.allowRevote && (
              <Button block variant="surface" onClick={start}>
                다시 투표하기
              </Button>
            )}
          </>
        ) : (
          <Button block disabled={issue.isPending} onClick={start}>
            {issue.isPending ? '투표권을 받는 중' : local.token ? '이어서 투표하기' : '투표하기'}
          </Button>
        )}
      </BottomCta>
    </VoterShell>
  );
}

export namespace DetailPage {
  export type Props = { id: string };
}
