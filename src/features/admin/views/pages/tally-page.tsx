import { useState } from 'react';

import { Link } from '@tanstack/react-router';

import {
  AdminHeader,
  Button,
  Card,
  CheckBadge,
  ConfirmDialog,
  Notice,
  Pill,
  ProgressBar,
  SectionTitle,
  Skeleton,
  buttonClass,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { cn, formatNumber, formatPct, maskStudentId } from '@/common/utils';
import {
  decryptionProgress,
  electionCan,
  useAdminStatus,
  useElectionAction,
  useOpenBallots,
  useTallyPreview,
} from '@/features/admin/viewmodels';
import {
  type ElectionStatus,
  BoardCheckPanel,
  ForcedTallyNotice,
  KeyFingerprint,
  MilestoneList,
  decisionView,
  decisionsOf,
  ParticipantSummaryView,
  endedNotice,
  isOpenElectorate,
  isRankedContest,
  milestoneProgress,
  milestonesOf,
  phaseOf,
  publishAudience,
  quorumPctOf,
  useElectionInfo,
  useParticipantSummary,
  useReleaseTally,
  visibilityOf,
} from '@/features/election';

import { AdminTable, StatTile, Td, TieBreakCard } from '../components';

type StepState = 'done' | 'current' | 'todo';

const count = (n: number | null | undefined) => (n == null ? '—' : formatNumber(n));

export function TallyPage({ id }: TallyPage.Props) {
  // 게시판 검증에는 확정된 선거 정보(ElectionJson)와 투표함 주소가 필요하다
  const info = useElectionInfo(id).data;
  const statusQuery = useAdminStatus(id);
  const action = useElectionAction(id);
  const release = useReleaseTally(id);
  const openBallots = useOpenBallots(id);
  const [asking, setAsking] = useState<'publish' | 'ballots' | null>(null);
  const [fullIds, setFullIds] = useState(false);
  const status = statusQuery.data;
  const can = electionCan(info?.me.permissions);

  // 기명투표는 표를 암호화하지 않아서 개표 위원의 복호화 단계가 없다
  const openBallot = status?.ballotType === 'OPEN';
  const trustees = status?.trustees ?? [];
  // 전원 방식은 위원 전원, 문턱 방식(실험 기능)은 정한 수의 부분 복호화가 모이면 집계할 수 있다
  const progress = decryptionProgress({
    trustees,
    decryptionsRequired: status?.decryptionsRequired,
    keyMode: status?.keyMode,
  });
  const { submitted, required, threshold } = progress;
  const allIn = openBallot || progress.ready;
  const missing = Math.max(0, required - submitted);
  const state = status?.status as ElectionStatus | undefined;
  const ended = state ? endedNotice(state) : null;
  const closed = !!state && phaseOf(state) !== 'open' && phaseOf(state) !== 'upcoming';
  const tallied = state === 'TALLIED' || state === 'PUBLISHED';
  const published = state === 'PUBLISHED';
  const quorum = quorumPctOf(status?.rules);
  const issued = status?.issued ?? null;
  const ballots = status?.ballots ?? null;
  const electorate = status?.electorate ?? null;
  // 명부 없는 선거는 무효 처리한 참여자를 뺀 유효 참여 수로 투표율을 계산한다
  const openElectorate = isOpenElectorate(status);
  const counted = issued === null ? null : (status?.valid ?? issued);
  const pct = counted !== null && electorate ? (counted / electorate) * 100 : null;
  // 마일스톤은 보여 주기만 한다. 개표 단계의 판정에는 쓰지 않는다.
  const milestones =
    counted !== null && electorate
      ? milestoneProgress(milestonesOf(status?.rules), electorate, counted)
      : [];
  const summary = useParticipantSummary(id, openElectorate && closed);
  // 기준을 넘었는지는 서버가 판정한 값을 쓴다. 옛 서버면 투표율로 견준다.
  const quorumMet =
    quorum === null ||
    (status?.quorumMet !== undefined && status.quorumMet !== null
      ? status.quorumMet
      : pct !== null && pct >= quorum);
  // 기준에 못 미쳤지만 강제로 개표하기로 했으면 기준을 넘은 것처럼 이어서 진행한다
  const forced = status?.forcedTally ?? null;
  const openable = quorumMet || !!forced;
  // 개표 기준이 있는 비밀투표는 기준 충족을 서버가 확인해 줘야 투표함이 부분 복호화를 받는다
  const needsRelease = !openBallot && quorum !== null;
  const released = !needsRelease || !!status?.tallyReleasedAt || !!forced || tallied;
  const stored = useTallyPreview(id, tallied && can.tally);
  const decisions = decisionsOf(stored.data?.outcome);
  const errorPct =
    issued !== null && ballots !== null && issued > 0
      ? (Math.abs(issued - ballots) / issued) * 100
      : null;
  const errorLimit = status?.rules.errorLimitPct ?? null;

  const steps: { title: string; desc: string; state: StepState }[] = [
    {
      title: '투표 마감',
      desc: closed ? '투표함이 닫혔어요.' : '투표가 끝나야 개표할 수 있어요.',
      state: closed ? 'done' : 'current',
    },
    {
      title: '개표 기준 확인',
      desc:
        pct === null
          ? '투표율을 불러오는 중이에요.'
          : quorum === null
            ? `투표율은 ${formatPct(pct)}이고, 개표 기준은 두지 않았어요.`
            : !quorumMet
              ? forced
                ? `투표율 ${formatPct(pct)}로 기준 ${formatPct(quorum)}에 못 미쳤지만 강제로 개표하기로 했어요.`
                : `투표율 ${formatPct(pct)}로 기준 ${formatPct(quorum)}에 못 미쳤어요. 표를 열 수 없어요.`
              : released
                ? `투표율 ${formatPct(pct)}로 기준 ${formatPct(quorum)}을 넘었어요.`
                : `투표율 ${formatPct(pct)}로 기준 ${formatPct(quorum)}을 넘었어요. 확인하면 개표 위원이 복호화를 낼 수 있어요.`,
      state: !closed ? 'todo' : openable && released ? 'done' : 'current',
    },
    ...(openBallot
      ? []
      : [
          {
            title: '개표 위원의 부분 복호화',
            desc: threshold
              ? `위원 ${trustees.length}명 중 ${required}명이 필요해요. 지금 ${submitted}명이 제출했어요.`
              : `위원 ${trustees.length}명 전원이 필요해요. 지금 ${submitted}명이 제출했어요.`,
            state: (!closed || !openable || !released
              ? 'todo'
              : allIn
                ? 'done'
                : 'current') as StepState,
          },
        ]),
    {
      title: '집계',
      desc: openBallot
        ? '기록된 표를 세어 결과를 저장해요.'
        : action.verifying
          ? `게시판의 표를 하나씩 검증하고 있어요. ${formatNumber(action.verifying.verified)} / ${formatNumber(action.verifying.total)}건을 마쳤어요. 이 화면을 닫지 말아 주세요.`
          : '게시판을 검증한 뒤 합계만 복호화한 결과를 저장해요. 표가 많으면 몇 분 걸릴 수 있어요.',
      state: tallied ? 'done' : closed && openable && released && allIn ? 'current' : 'todo',
    },
    {
      title: '결과 공표',
      desc: published
        ? '공표됐어요.'
        : `공표하면 ${publishAudience(visibilityOf(status))} 결과와 증명을 볼 수 있어요.`,
      state: published ? 'done' : tallied ? 'current' : 'todo',
    },
  ];
  const current = ended ? undefined : steps.find((s) => s.state === 'current');
  const contests = status?.contests ?? [];

  return (
    <>
      <AdminHeader
        eyebrow={`${status?.title ?? '선거'} 개표`}
        title={
          ended
            ? ended.title.replace('투표예요', '선거예요')
            : published
              ? '결과를 공표했어요'
              : tallied
                ? '결과를 공표할 수 있어요'
                : !status
                  ? '개표'
                  : !closed
                    ? '아직 투표 중이에요'
                    : !openable
                      ? '개표 기준에 못 미쳤어요'
                      : !released
                        ? '개표 기준을 확인해 주세요'
                        : allIn
                          ? '집계할 수 있어요'
                          : `개표 위원 ${missing}명이 더 필요해요`
        }
        actions={
          <Link
            to="/admin/elections/$id"
            params={{ id }}
            className={buttonClass({ variant: 'secondary', size: 'sm' })}
          >
            진행 현황
          </Link>
        }
      />
      {statusQuery.isError && <Notice tone="negative">{errorMessage(statusQuery.error)}</Notice>}
      {action.isError && <Notice tone="negative">{errorMessage(action.error)}</Notice>}
      {release.isError && <Notice tone="negative">{errorMessage(release.error)}</Notice>}
      {ended && (
        <Notice tone="warning">
          {ended.lead}
          {status?.endedReason ? ` 사유: ${status.endedReason}` : ''}
        </Notice>
      )}
      <ForcedTallyNotice forced={forced} status={state ?? ''} quorumPct={quorum} />
      {!ended && closed && !tallied && !openable && (
        <Notice tone="warning">
          개표 기준에 못 미쳐서 표를 열 수 없어요. 진행 현황에서 투표 기간을 연장하거나, 미개표로
          종결하거나, 이유를 남기고 강제로 개표할 수 있어요.
        </Notice>
      )}

      <div className="flex flex-wrap items-start gap-6 max-[760px]:gap-4">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5 max-[760px]:gap-4">
          {milestones.length > 0 && pct !== null && (
            <Card tone="admin" as="section" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <SectionTitle>투표율</SectionTitle>
                <span className="text-sm font-bold">{formatPct(pct)}</span>
              </div>
              <ProgressBar
                value={pct}
                threshold={quorum ?? undefined}
                marks={milestones.map((m) => m.percent)}
                label="투표율"
              />
              <MilestoneList milestones={milestones} />
              <span className="text-ink-2 text-[13px] leading-[18px]">
                마일스톤은 투표율이 어디까지 왔는지 보여 주는 표시예요. 개표할 수 있는지는
                {quorum === null
                  ? ' 따지지 않아요. 이 선거에는 개표 기준이 없어요.'
                  : ` 개표 기준 ${formatPct(quorum)}으로만 정해요.`}
              </span>
            </Card>
          )}
          <Card tone="admin" as="section">
            <ol className="m-0 flex list-none flex-col p-0">
              {steps.map((s, i) => (
                <li
                  key={s.title}
                  className="border-line flex items-start gap-3.5 border-b py-4 first:pt-0 last:border-b-0 last:pb-0"
                >
                  {s.state === 'done' ? (
                    <CheckBadge className="mt-0.5 size-6" />
                  ) : (
                    <span
                      className={cn(
                        'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold',
                        s.state === 'current' ? 'bg-accent text-white' : 'bg-chip text-ink-2',
                      )}
                    >
                      {i + 1}
                    </span>
                  )}
                  <div className="flex min-w-0 flex-col gap-[5px]">
                    <span
                      className={cn(
                        'text-[15px] font-semibold',
                        s.state === 'todo' && 'text-ink-2',
                      )}
                    >
                      {s.title}
                    </span>
                    <span className="text-ink-2 text-[13px] leading-[18px]">{s.desc}</span>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex flex-wrap gap-2.5">
              {needsRelease && !released && !ended && (
                <Button
                  size="sm"
                  disabled={!closed || !openable || release.isPending}
                  onClick={() => release.mutate()}
                >
                  {release.isPending ? '확인하는 중이에요' : '개표 기준 확인'}
                </Button>
              )}
              <Button
                size="sm"
                variant={current?.title === '집계' ? 'primary' : 'secondary'}
                disabled={current?.title !== '집계' || action.isPending || !can.tally}
                onClick={() => action.mutate('tally')}
              >
                {action.verifying ? '집계하는 중' : '집계하기'}
              </Button>
              <Button
                size="sm"
                variant={current?.title === '결과 공표' ? 'primary' : 'secondary'}
                disabled={current?.title !== '결과 공표' || action.isPending || !can.publish}
                onClick={() => setAsking('publish')}
              >
                결과 공표
              </Button>
            </div>
          </Card>

          {openElectorate && closed && !ended && (
            <Card tone="admin" as="section" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionTitle>참여와 무효 처리</SectionTitle>
                {summary.data?.atRisk != null && (
                  <Pill tone={summary.data.atRisk ? 'warning' : 'positive'}>
                    {summary.data.atRisk ? '결과가 바뀔 수 있는 범위' : '결과에 영향 없음'}
                  </Pill>
                )}
              </div>
              {summary.isPending && <Skeleton className="h-5 w-3/5" />}
              {summary.isError && <Notice tone="negative">{errorMessage(summary.error)}</Notice>}
              {summary.data && (
                <ParticipantSummaryView
                  summary={summary.data}
                  contests={contests.map((c) => c.options.map((o) => o.label))}
                />
              )}
              {!published && (
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  참여자는 진행 현황의 참여자 목록에서 살펴보고 무효로 처리할 수 있어요. 결과를
                  공표한 뒤에는 바꿀 수 없으니 공표하기 전에 마쳐 주세요.
                </span>
              )}
            </Card>
          )}

          {info?.election && tallied && info.election.contests.some(isRankedContest) && (
            <TieBreakCard id={id} election={info.election} published={published} />
          )}

          {tallied && can.tally && contests.some((c) => c.type !== 'RANKED') && (
            <Card tone="admin" as="section" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionTitle>개표 결과</SectionTitle>
                <Pill tone={published ? 'positive' : 'warning'}>
                  {published ? '공표함' : '아직 공표 전'}
                </Pill>
              </div>
              {stored.isPending && <Skeleton className="h-5 w-3/5" />}
              {stored.isError && <Notice tone="negative">{errorMessage(stored.error)}</Notice>}
              {stored.data?.counts?.map((row, k) => {
                const contest = contests[k];
                // 순위 선택 문항은 위의 순위 선택 개표 결과가 단계별로 보여 준다
                if (contest?.type === 'RANKED') return null;
                const labels = contest?.options.map((o) => o.label) ?? [];
                const decision = decisions[k] ? decisionView(decisions[k], labels) : null;
                return (
                  <div
                    key={k}
                    className="border-line flex flex-col gap-2.5 border-b pb-4 last:border-b-0 last:pb-0"
                  >
                    <span className="text-ink-2 text-[13px] font-semibold break-words">
                      {contest?.title ?? `${k + 1}번 문항`}
                    </span>
                    {decision && (
                      <div className="flex flex-col gap-1">
                        <span
                          className={cn(
                            'text-xl font-bold tracking-[-0.3px] break-words',
                            decision.tone === 'positive' && 'text-positive',
                            decision.tone === 'warning' && 'text-warning',
                          )}
                        >
                          {decision.verdict}
                        </span>
                        <span className="text-ink-2 text-[13px] leading-[18px]">
                          {decision.detail}
                        </span>
                      </div>
                    )}
                    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                      {row.map((n, i) => (
                        <li key={i} className="flex justify-between gap-3 text-[15px]">
                          <span className="min-w-0 break-words">{labels[i] ?? `${i + 1}번`}</span>
                          <span className="font-semibold tabular-nums">{formatNumber(n)}표</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              {!published && (
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  공표하기 전에는 개표할 수 있는 관리자에게만 보여요.
                </span>
              )}
            </Card>
          )}

          {openBallot && tallied && can.viewBallots && (
            <Card tone="admin" as="section" className="flex flex-col gap-3">
              <SectionTitle>사람별 선택</SectionTitle>
              <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
                기명투표라서 누가 무엇을 골랐는지 볼 수 있어요. 볼 때마다 감사 기록에 남고, 선거
                시행세칙이 정한 일에만 써 주세요.
              </p>
              {openBallots.isError && (
                <Notice tone="negative">{errorMessage(openBallots.error)}</Notice>
              )}
              {!openBallots.data && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="self-start"
                  disabled={openBallots.isPending}
                  onClick={() => setAsking('ballots')}
                >
                  {openBallots.isPending ? '불러오는 중이에요' : '사람별 선택 보기'}
                </Button>
              )}
              {openBallots.data && (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="self-start"
                    onClick={() => setFullIds((v) => !v)}
                  >
                    {fullIds ? '학번 가리기' : '학번 전체 보기'}
                  </Button>
                  {openBallots.data.ballots.length === 0 ? (
                    <span className="text-ink-2 text-sm">낸 표가 없어요.</span>
                  ) : (
                    <AdminTable
                      head={['학번', '이름', ...openBallots.data.contests.map((c) => c.title)]}
                      minWidth={480}
                    >
                      {openBallots.data.ballots.map((b) => (
                        <tr key={b.studentId}>
                          <Td header className="whitespace-nowrap tabular-nums">
                            {fullIds ? b.studentId : maskStudentId(b.studentId)}
                          </Td>
                          <Td className="break-words">
                            {b.name}
                            {b.excluded && (
                              <Pill tone="warning" className="ml-2">
                                제외됨
                              </Pill>
                            )}
                          </Td>
                          {b.choices.map((c, k) => (
                            <Td key={k} className="break-words">
                              {openBallots.data.contests[k]?.options[c]?.label ?? '—'}
                            </Td>
                          ))}
                        </tr>
                      ))}
                    </AdminTable>
                  )}
                </>
              )}
            </Card>
          )}

          <Card tone="admin" as="section" className="flex flex-col gap-4">
            <SectionTitle>오차</SectionTitle>
            <div className="grid grid-cols-3 gap-3 max-[520px]:grid-cols-1">
              <StatTile
                label={openBallot ? '투표한 사람 / 표' : '발급 / 제출'}
                value={`${count(issued)} / ${count(ballots)}`}
              />
              <StatTile
                label={`오차율${errorLimit !== null ? ` (한도 ${formatPct(errorLimit)})` : ''}`}
                value={errorPct !== null ? formatPct(errorPct) : '—'}
                tone={
                  errorPct !== null && errorLimit !== null && errorPct > errorLimit
                    ? 'warning'
                    : 'neutral'
                }
              />
              <StatTile
                label={openElectorate ? '전체 학생 수' : '선거인'}
                value={electorate !== null ? `${formatNumber(electorate)}명` : '—'}
              />
            </div>
          </Card>

          {info?.election && (
            <Card tone="admin" as="section" className="flex flex-col gap-4">
              <SectionTitle>투표함 무결성</SectionTitle>
              <BoardCheckPanel
                election={info.election}
                boxUrl={info.boxUrl}
                label="게시판 직접 검증하기"
              />
            </Card>
          )}
        </div>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-5 max-[760px]:gap-4">
          {openBallot ? (
            <Card tone="admin" as="section" className="flex flex-col gap-2">
              <SectionTitle>기명투표</SectionTitle>
              <span className="text-ink-2 text-sm leading-[21px]">
                표를 암호화하지 않아서 개표 위원의 복호화 없이 바로 셀 수 있어요.
              </span>
            </Card>
          ) : (
            <>
              <Card tone="admin" as="section" className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3">
                  <SectionTitle>개표 위원</SectionTitle>
                  <span className="text-ink-2 text-sm font-semibold">
                    {submitted} / {required}
                    {threshold ? '명 필요' : ''}
                  </span>
                </div>
                <div
                  role="img"
                  aria-label={
                    threshold
                      ? `부분 복호화 ${required}개가 필요하고 ${submitted}개 제출됨`
                      : `부분 복호화 ${trustees.length}개 중 ${submitted}개 제출됨`
                  }
                  className="flex gap-1.5"
                >
                  {trustees.map((t) => (
                    <span
                      key={t.userId}
                      className={cn(
                        'h-2 flex-1 rounded-full',
                        t.decryptionSubmitted ? 'bg-accent' : 'bg-line-strong',
                      )}
                    />
                  ))}
                </div>
                {trustees.map((t) => (
                  <div key={t.userId} className="flex items-center gap-3">
                    <span className="bg-accent-soft text-accent-strong flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold">
                      {t.index + 1}
                    </span>
                    <span className="min-w-0 flex-1 text-[15px] font-semibold break-words">
                      {t.name}
                    </span>
                    <Pill tone={t.decryptionSubmitted ? 'positive' : 'neutral'}>
                      {t.decryptionSubmitted
                        ? '제출함'
                        : threshold && progress.ready
                          ? '내지 않아도 돼요'
                          : '기다리는 중'}
                    </Pill>
                  </div>
                ))}
              </Card>
              <Card tone="admin" as="section" className="flex flex-col gap-3">
                {info?.me.trustee && (
                  <Link
                    to="/elections/$id/trustee"
                    params={{ id }}
                    className={buttonClass({ size: 'sm', block: true })}
                  >
                    내 부분 복호화 제출하기
                  </Link>
                )}
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  {threshold
                    ? `위원은 각자 개표 위원 화면에서 맡겨 둔 비밀을 열어 제출해요. 위원 ${trustees.length}명 중 아무나 ${required}명이 내면 개표할 수 있어요. 실험 기능이에요.`
                    : '위원은 각자 개표 위원 화면에서 맡겨 둔 비밀키를 열어 제출해요. 한 명이라도 키를 잃으면 개표할 수 없어요.'}
                </span>
                {status?.closing && (
                  <>
                    <span className="text-sm font-semibold">마감 공고</span>
                    <span className="text-ink-2 text-[13px] leading-[18px]">
                      게시판 기록 {formatNumber(status.closing.entries)}건, 끝 값은 아래 64자예요.
                    </span>
                    <KeyFingerprint value={status.closing.head} label="게시판 끝 값" />
                    <span className="font-mono text-[13px] leading-[18px] break-all select-all">
                      {status.closing.head}
                    </span>
                    <span className="text-ink-2 text-[13px] leading-[18px]">
                      기록 수와 끝 값 64자를 줄이지 말고 그대로 공고해 주세요. 위원은 공고에서 읽은
                      끝 값을 직접 적어야 복호화할 수 있어요. 이 값은 서버가 투표함에서 읽어 온
                      것이니, 공고하기 전에 위의 게시판 직접 검증하기로 내려받은 게시판과 같은지도
                      확인해 주세요.
                    </span>
                  </>
                )}
              </Card>
            </>
          )}
        </aside>
      </div>
      <ConfirmDialog
        open={asking === 'publish'}
        title="결과를 공표할까요?"
        description={`공표하면 ${publishAudience(visibilityOf(status))} 결과를 볼 수 있고, 되돌리려면 무효 처리를 해야 해요.${
          visibilityOf(status) === 'PUBLIC' ? '' : ' 공표한 뒤에는 공개 범위를 넓히는 것만 돼요.'
        }`}
        confirmLabel="공표하기"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          action.mutate('publish');
        }}
      />
      <ConfirmDialog
        open={asking === 'ballots'}
        title="사람별 선택을 볼까요?"
        description="누가 무엇을 골랐는지 화면에 나와요. 본 사실은 감사 기록에 남아요."
        confirmLabel="보기"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          openBallots.mutate();
        }}
      />
    </>
  );
}

export namespace TallyPage {
  export type Props = { id: string };
}
