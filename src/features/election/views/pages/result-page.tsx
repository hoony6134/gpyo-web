import {
  BackLink,
  Card,
  CenterState,
  InfoRow,
  Notice,
  PageTitle,
  Pill,
  ProgressBar,
  VoterShell,
} from '@/common/components';
import { errorMessage, isHttpError } from '@/common/lib';
import { cn, formatDateTime, formatNumber, formatPct } from '@/common/utils';
import {
  boardRecordNote,
  decisionView,
  decisionsOf,
  electorateWord,
  endedNotice,
  isOpenBallot,
  isOpenElectorate,
  lastExtension,
  isRankedContest,
  outcomeHeadline,
  quorumPctOf,
  rankedOrderOf,
  rankedReport,
  statusBadge,
  useElection,
  useParticipantSummary,
  useResult,
  visibilityOf,
} from '@/features/election/viewmodels';

import {
  BoardCheckPanel,
  ForcedTallyNotice,
  ParticipantSummaryView,
  QueryState,
  RankedResult,
} from '../components';

const pctOf = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

export function ResultPage({ id }: ResultPage.Props) {
  const electionQuery = useElection(id);
  const resultQuery = useResult(id);
  const detail = electionQuery.data;
  const result = resultQuery.data;
  // 명부 없는 선거: 참여, 무효 처리, 유효 참여 수를 따로 받아 보여 준다. 이름은 오지 않는다.
  const openElectorate = isOpenElectorate(detail);
  const summary = useParticipantSummary(id, openElectorate && !!result).data;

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

  const contests = election.contests;
  const decisions = decisionsOf(result.outcome);
  const ended = endedNotice(result.status ?? detail.status);
  const extended = lastExtension(result) ?? lastExtension(detail);
  const open = isOpenBallot(result) || isOpenBallot(detail);
  const header = (
    <>
      <BackLink to="/" />
      <div className="mt-1 flex items-center gap-2">
        <Pill tone={badge.tone}>{badge.label}</Pill>
        <span className="text-ink-2 min-w-0 text-[13px] leading-[18px]">{election.title}</span>
      </div>
    </>
  );
  const forced = result.forcedTally ?? null;
  const forcedNote = (className: string) => (
    <ForcedTallyNotice
      forced={forced}
      status={result.status ?? detail.status}
      quorumPct={quorum}
      className={className}
    />
  );
  const extensionNote = extended && (
    <Notice tone="accent" className="mt-3">
      투표 기간을 {formatDateTime(extended.closesAt)}까지 연장한 선거예요.
      {extended.reason ? ` 이유: ${extended.reason}` : ''}
    </Notice>
  );

  // 취소·미개표 종결·무효 처리: 득표가 없고 공고만 있다
  if (ended || result.counts === null) {
    const notice = ended ?? { title: '결과가 없어요', lead: '' };
    const pct = result.outcome?.turnoutPct;
    return (
      <VoterShell tone="grouped" as="main" className="pt-[max(env(safe-area-inset-top),48px)]">
        {header}
        <PageTitle className="mt-2.5">{notice.title}</PageTitle>
        <p className="text-ink-2 m-0 mt-2 text-[15px] leading-[22px]">{notice.lead}</p>
        <Card className="mt-5 flex flex-col gap-3.5">
          <InfoRow label="이유">{result.endedReason ?? '적지 않았어요'}</InfoRow>
          {result.endedAt && (
            <InfoRow label="처리한 시각">{formatDateTime(result.endedAt)}</InfoRow>
          )}
          {result.electorate !== null && !summary && (
            <InfoRow label={electorateWord(detail)}>{formatNumber(result.electorate)}명</InfoRow>
          )}
          {result.issued !== null && result.electorate !== null && !summary && (
            <InfoRow label="투표율">
              {formatPct(pct ?? pctOf(result.issued, result.electorate))} (
              {formatNumber(result.issued)}명 참여)
            </InfoRow>
          )}
          {quorum !== null && !summary && (
            <InfoRow label="개표 기준">투표율 {formatPct(quorum)} 이상</InfoRow>
          )}
        </Card>
        {summary && (
          <Card className="mt-3">
            <ParticipantSummaryView summary={summary} contests={contests.map((c) => c.options)} />
          </Card>
        )}
        {forcedNote('mt-3')}
        {extensionNote}
      </VoterShell>
    );
  }

  // 순위 선택 문항 하나뿐이면 당선자는 아래에서 표 수로 다시 계산해 보여 준다. 제목에 서버의 판정을 되풀이하지 않는다.
  const headline =
    contests.length === 1 && isRankedContest(contests[0])
      ? null
      : outcomeHeadline(result.outcome, contests);
  const ballots = result.ballots ?? 0;
  const electorate = result.electorate ?? 0;
  const issued = result.issued ?? 0;
  // 명부 없는 선거의 투표율과 개표 기준은 서버가 유효 참여 수로 계산한 값을 쓴다
  const turnoutPct = summary ? summary.pct : pctOf(ballots, electorate);
  const quorumMet = !forced && (summary?.quorumMet ?? (quorum !== null && turnoutPct >= quorum));
  const errorPct = pctOf(Math.abs(issued - ballots), issued);
  const limit = detail.rules?.errorLimitPct;

  return (
    <VoterShell tone="grouped" as="main" className="pt-[max(env(safe-area-inset-top),48px)]">
      {header}
      <PageTitle className="mt-2.5">{headline ?? '결과가 공표됐어요'}</PageTitle>
      {forcedNote('mt-5')}

      {contests.map((contest, k) => {
        const counts = result.counts?.[k] ?? [];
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
        const decision = decisions[k] ? decisionView(decisions[k], contest.options) : null;
        return (
          <Card key={k} className={cn('flex flex-col gap-5', k === 0 ? 'mt-5' : 'mt-3')}>
            {contests.length > 1 && (
              <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
                {contest.title || `문항 ${k + 1}`}
              </span>
            )}
            {decision && (
              <div className="flex flex-col gap-1.5">
                <span
                  className={cn(
                    'text-[19px] leading-[26px] font-bold tracking-[-0.3px]',
                    decision.tone === 'positive' && 'text-positive',
                    decision.tone === 'warning' && 'text-warning',
                  )}
                >
                  {decision.verdict}
                </span>
                <span className="text-ink-2 text-[13px] leading-[18px]">{decision.detail}</span>
              </div>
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
                      {formatNumber(n)}표 ({formatPct(pctOf(n, total))})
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
          {formatNumber(summary ? summary.valid : ballots)} / {formatNumber(electorate)}명
        </Stat>
        <Stat
          label="개표 기준"
          value={quorum === null ? '없음' : quorumMet ? '충족' : '미달'}
          tone={quorum === null ? undefined : quorumMet ? 'positive' : 'warning'}
        >
          {quorum === null ? '—' : `${formatPct(quorum)} 이상`}
        </Stat>
        <Stat label="오차" value={formatPct(errorPct)}>
          {limit == null ? '발급 대비' : `한도 ${formatPct(limit)}`}
        </Stat>
      </div>

      <Card className="mt-3 flex flex-col gap-3.5">
        <InfoRow label={open ? '투표한 사람 / 센 표' : '투표권 발급 / 제출된 표'}>
          {formatNumber(issued)} / {formatNumber(ballots)}
        </InfoRow>
        {!summary && <InfoRow label={electorateWord(detail)}>{formatNumber(electorate)}명</InfoRow>}
      </Card>
      {summary && (
        <Card className="mt-3">
          <ParticipantSummaryView summary={summary} contests={contests.map((c) => c.options)} />
        </Card>
      )}
      {extensionNote}

      {open ? (
        <Notice tone="neutral" className="mt-3" icon={false}>
          기명투표로 진행한 선거예요. 투표함과 암호화를 쓰지 않아서 게시판 검증은 없어요. 누가
          무엇을 골랐는지는 선거 관리자만 볼 수 있어요.
        </Notice>
      ) : (
        <div className="mt-auto pt-8">
          <BoardCheckPanel
            election={election}
            boxUrl={detail.boxUrl}
            buttonVariant="surface"
            note={boardRecordNote(visibilityOf(detail))}
          />
        </div>
      )}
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
