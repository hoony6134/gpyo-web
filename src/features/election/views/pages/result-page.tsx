import {
  BackLink,
  Card,
  CenterState,
  InfoRow,
  PageTitle,
  Pill,
  ProgressBar,
  VoterShell,
} from '@/common/components';
import { errorMessage, isHttpError } from '@/common/lib';
import { cn, formatNumber, formatPct } from '@/common/utils';
import {
  isRankedContest,
  outcomeHeadline,
  quorumPctOf,
  rankedOrderOf,
  rankedReport,
  statusBadge,
  useElection,
  useResult,
} from '@/features/election/viewmodels';

import { BoardCheckPanel, QueryState, RankedResult } from '../components';

const pctOf = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

export function ResultPage({ id }: ResultPage.Props) {
  const electionQuery = useElection(id);
  const resultQuery = useResult(id);
  const detail = electionQuery.data;
  const result = resultQuery.data;

  if (!detail)
    return (
      <QueryState tone="grouped" loading={electionQuery.isPending} error={electionQuery.error} />
    );

  const { election } = detail;
  const badge = statusBadge(detail.status);
  const quorum = quorumPctOf(detail.rules);

  if (!result)
    return (
      <VoterShell tone="grouped" as="main">
        <BackLink to="/" />
        {resultQuery.isPending ? (
          <CenterState loading />
        ) : (
          <CenterState
            title={
              isHttpError(resultQuery.error, 404) || isHttpError(resultQuery.error, 403)
                ? '아직 결과가 공표되지 않았어요'
                : '결과를 불러오지 못했어요'
            }
            description={
              isHttpError(resultQuery.error, 404) ? undefined : errorMessage(resultQuery.error)
            }
          />
        )}
      </VoterShell>
    );

  const turnoutPct = pctOf(result.ballots, result.electorate);
  const errorPct = pctOf(Math.abs(result.issued - result.ballots), result.issued);
  const limit = detail.rules?.errorLimitPct;

  return (
    <VoterShell tone="grouped" as="main" className="pt-[max(env(safe-area-inset-top),48px)]">
      <BackLink to="/" />
      <div className="mt-1 flex items-center gap-2">
        <Pill tone={badge.tone}>{badge.label}</Pill>
        <span className="text-ink-2 min-w-0 text-[13px] leading-[18px]">{election.title}</span>
      </div>
      <PageTitle className="mt-2.5">
        {outcomeHeadline(result.outcome) ?? '결과가 공표됐어요'}
      </PageTitle>

      {election.contests.map((contest, k) => {
        const counts = result.counts[k] ?? [];
        const total = counts.reduce((a, b) => a + b, 0);
        const top = Math.max(...counts, 0);
        const ranked = isRankedContest(contest)
          ? rankedReport(contest, counts, rankedOrderOf(result.outcome, k))
          : null;
        if (ranked)
          return (
            <Card key={k} className={cn('flex flex-col gap-4', k === 0 ? 'mt-5' : 'mt-3')}>
              {election.contests.length > 1 && (
                <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
                  {contest.title || `문항 ${k + 1}`}
                </span>
              )}
              <RankedResult report={ranked} />
            </Card>
          );
        return (
          <Card key={k} className={cn('flex flex-col gap-5', k === 0 ? 'mt-5' : 'mt-3')}>
            {election.contests.length > 1 && (
              <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
                {contest.title || `문항 ${k + 1}`}
              </span>
            )}
            {contest.options.map((option, o) => {
              const n = counts[o] ?? 0;
              const lead = n === top && n > 0;
              return (
                <div key={o} className="flex flex-col gap-2.5">
                  <div
                    className={cn(
                      'flex justify-between gap-3 text-[15px]',
                      lead ? 'font-bold' : 'font-semibold',
                    )}
                  >
                    <span className="min-w-0">{option}</span>
                    <span className="shrink-0">
                      {formatNumber(n)}표 · {formatPct(pctOf(n, total))}
                    </span>
                  </div>
                  <ProgressBar
                    value={pctOf(n, total)}
                    tone={lead ? 'accent' : 'muted'}
                    size="md"
                    label={`${option} 득표율`}
                  />
                </div>
              );
            })}
          </Card>
        );
      })}

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <Stat label="투표율" value={formatPct(turnoutPct)}>
          {formatNumber(result.ballots)} / {formatNumber(result.electorate)}명
        </Stat>
        <Stat
          label="개표 기준"
          value={quorum === null ? '없음' : turnoutPct >= quorum ? '충족' : '미달'}
          tone={quorum === null ? undefined : turnoutPct >= quorum ? 'positive' : 'warning'}
        >
          {quorum === null ? '—' : `${formatPct(quorum)} 이상`}
        </Stat>
        <Stat label="오차" value={formatPct(errorPct)}>
          {limit == null ? '발급 대비' : `한도 ${formatPct(limit)}`}
        </Stat>
      </div>

      <Card className="mt-3 flex flex-col gap-3.5">
        <InfoRow label="투표권 발급 / 제출된 표">
          {formatNumber(result.issued)} / {formatNumber(result.ballots)}
        </InfoRow>
        <InfoRow label="선거인">{formatNumber(result.electorate)}명</InfoRow>
      </Card>

      <div className="mt-auto pt-8">
        <BoardCheckPanel election={election} boxUrl={detail.boxUrl} buttonVariant="surface" />
      </div>
    </VoterShell>
  );
}

function Stat({
  label,
  value,
  tone,
  children,
}: {
  label: string;
  value: string;
  tone?: 'positive' | 'warning';
  children: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-[5px] px-3 py-3.5">
      <span className="text-ink-2 text-[13px] leading-[18px]">{label}</span>
      <span
        className={cn(
          'text-xl font-bold',
          tone === 'positive' && 'text-positive',
          tone === 'warning' && 'text-warning',
        )}
      >
        {value}
      </span>
      <span className="text-ink-2 text-[13px] leading-[18px]">{children}</span>
    </Card>
  );
}

export namespace ResultPage {
  export type Props = { id: string };
}
