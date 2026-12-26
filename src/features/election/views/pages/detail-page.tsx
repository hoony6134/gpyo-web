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
  LOGIN_GATE_NOTE,
  OPEN_BALLOT_NOTICE,
  TokenUnavailableError,
  endedNotice,
  isAbstain,
  isOpenBallot,
  isOpenElectorate,
  isRestricted,
  isThreshold,
  keyModeLine,
  localReceiptOf,
  lastExtension,
  materialsOf,
  methodLabel,
  phaseOf,
  milestoneName,
  milestonesOf,
  quorumPctOf,
  statusBadge,
  useElection,
  useElectionSeal,
  useIssueToken,
  useLocalVote,
  useMyOpenBallot,
  useTurnout,
  visibilityLabel,
  visibilityOf,
} from '@/features/election/viewmodels';

import {
  ForcedTallyNotice,
  KeyFingerprint,
  MaterialLinks,
  OrgName,
  QueryState,
  QuorumMeter,
} from '../components';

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
  const openBallot = isOpenBallot(detail);
  const mine = useMyOpenBallot(id, openBallot && !!detail?.me.eligible);
  // 표를 잠그는 데 실제로 쓰는 키와 선거 지문. 서버가 준 글자가 아니라 선거 정의에서 계산한다.
  const sealQuery = useElectionSeal(detail);
  const seal = sealQuery.data ?? null;

  if (!detail) return <QueryState tone="grouped" loading={query.isPending} error={query.error} />;

  const { election, status, me } = detail;
  const phase = phaseOf(status);
  const badge = statusBadge(status);
  const turnout = turnoutQuery.data?.state === 'ok' ? turnoutQuery.data.turnout : null;
  const quorum = quorumPctOf(detail.rules);
  const extended = lastExtension(detail);
  const ended = endedNotice(status);
  const myChoices = mine.data?.choices ?? null;
  // 개표 위원 키의 방식은 누가 보든 같은 문장으로 알린다
  const modeLine = keyModeLine(detail.keyMode);
  const openElectorate = isOpenElectorate(detail);

  const start = () =>
    openBallot
      ? void navigate({ to: '/elections/$id/vote', params: { id } })
      : issue.mutate(undefined, {
          // 옛 저장분을 옮겨 왔는데 이미 낸 표가 있고 다시 투표할 수 없으면 고르는 화면으로 가지 않는다
          onSuccess: () =>
            !election.allowRevote && localReceiptOf(id)
              ? undefined
              : navigate({ to: '/elections/$id/vote', params: { id } }),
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

      {ended && (
        <Notice tone="warning" className="mt-5">
          {ended.title}. {detail.endedReason ? `이유: ${detail.endedReason}` : ended.lead}
        </Notice>
      )}
      {extended && !ended && (
        <Notice tone="accent" className="mt-5">
          투표 기간이 연장됐어요. 새 마감은 {formatDateTime(extended.closesAt)}이에요.
          {extended.reason ? ` 이유: ${extended.reason}` : ''}
        </Notice>
      )}
      {!ended && (
        <ForcedTallyNotice
          forced={detail.forcedTally}
          status={status}
          quorumPct={quorum}
          className={extended ? 'mt-3' : 'mt-5'}
        />
      )}
      {openBallot && !ended && (
        <Notice tone="warning" className={extended || detail.forcedTally ? 'mt-3' : 'mt-5'}>
          {OPEN_BALLOT_NOTICE}
        </Notice>
      )}

      {detail.closing && !openBallot && (
        <Card className="mt-5 flex flex-col gap-3">
          <span className="text-[15px] font-semibold">마감 공고</span>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            투표가 끝난 게시판의 기록은 {formatNumber(detail.closing.entries)}건이고, 끝 값은 아래
            64자예요. 개표 위원은 이 값의 게시판에 대해서만 복호화해요. 선거관리 기구의 공고와 견줘
            보세요.
          </span>
          <KeyFingerprint value={detail.closing.head} label="게시판 끝 값" />
        </Card>
      )}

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
        {modeLine && <InfoRow label="개표">{modeLine}</InfoRow>}
        {quorum !== null && <InfoRow label="개표 기준">투표율 {formatPct(quorum)} 이상</InfoRow>}
        {milestonesOf(detail.rules).length > 0 && (
          <InfoRow label="마일스톤">
            {milestonesOf(detail.rules)
              .map((m) => milestoneName(m))
              .join(', ')}
          </InfoRow>
        )}
        {openElectorate ? (
          <>
            <InfoRow label="투표할 수 있는 사람">로그인한 모든 사용자</InfoRow>
            {detail.electorateTotal != null && (
              <InfoRow label="전체 학생 수">{formatNumber(detail.electorateTotal)}명</InfoRow>
            )}
          </>
        ) : (
          <InfoRow label="내 선거권">
            {me.eligible ? (
              <span className="text-positive flex items-center justify-end gap-1.5">
                <CheckBadge /> 명부에 있어요
              </span>
            ) : (
              <span className="text-warning">명부에 없어요</span>
            )}
          </InfoRow>
        )}
        {isRestricted(detail) && (
          <InfoRow label="공개 범위">{visibilityLabel(visibilityOf(detail))}</InfoRow>
        )}
        {extended && (
          <InfoRow label="원래 마감">
            {formatDateTime(detail.extensions![0].previousClosesAt)}
          </InfoRow>
        )}
        {me.eligible && !openBallot && (
          <InfoRow label="투표권">
            {/* 받은 시각은 보여 주지 않는다: 서버도 표와 이어 볼 수 없게 날짜까지만 남기는 값이다 */}
            {me.tokenIssuedAt ? '받았어요' : '아직 받지 않았어요'}
          </InfoRow>
        )}
        {me.eligible && openBallot && (
          <InfoRow label="내 표">
            {myChoices
              ? myChoices.map((c, k) => election.contests[k]?.options[c] ?? '').join(', ')
              : '아직 내지 않았어요'}
          </InfoRow>
        )}
      </Card>

      {openElectorate && (
        <p className="text-ink-2 m-0 mt-3 px-1 text-[13px] leading-[18px] break-words">
          선거인 명부 없이 진행하는 투표예요. {LOGIN_GATE_NOTE} 한 사람은 한 번만 참여할 수 있고,
          참여하면 학번과 이름이 참여 기록에 남아요. 마감한 뒤 선거관리 기구가 자격이 없는 참여를
          무효로 처리할 수 있어요.
          {detail.electorateNote ? ` 전체 학생 수의 출처: ${detail.electorateNote}` : ''}
        </p>
      )}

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

            {sealQuery.isError && (
              <Notice tone="negative" className="mt-6">
                선거 공개키를 계산하지 못해서 투표를 시작할 수 없어요.{' '}
                {errorMessage(sealQuery.error)}
              </Notice>
            )}
            {seal && (
              <section>
                <h2 className="text-ink-2 m-0 mt-6 mb-2.5 text-[15px] font-semibold">
                  선거 공개키와 선거 지문
                </h2>
                <Card className="flex flex-col gap-3">
                  {seal.problem && (
                    <Notice tone="negative">
                      {seal.problem} 이 기기에서는 투표를 시작하지 않아요. 관리자에게 알려 주세요.
                    </Notice>
                  )}
                  {seal.key && (
                    <>
                      <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
                        선거 공개키
                      </span>
                      <KeyFingerprint value={seal.key} label="선거 공개키" />
                    </>
                  )}
                  <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
                    선거 지문
                  </span>
                  <KeyFingerprint value={seal.fingerprint} label="선거 지문" />
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    선거 공개키는 표를 잠그는 데 쓰는 키예요. 선거 지문은 문항, 선택지, 투표권 발급
                    키, 개표 위원 키를 모두 묶은 값이에요. 둘 다 이 기기가 받은 선거 정보에서 직접
                    계산했어요. 선거관리 기구가 공고한 값과 같으면 내가 보는 선거가 공고된 선거와
                    같아요. 다르면 투표하지 말고 관리자에게 알려 주세요.
                    {isThreshold(detail.keyMode) &&
                      ' 이 선거는 정한 수의 위원이 모이면 개표하는 방식을 쓰는데, 아직 외부 검토를 받지 않은 실험 기능이에요.'}
                  </span>
                </Card>
              </section>
            )}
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
        ) : phase === 'published' || phase === 'ended' ? (
          <Link to="/elections/$id/result" params={{ id }} className={buttonClass({ block: true })}>
            {phase === 'ended' ? '공고 보기' : '결과 보기'}
          </Link>
        ) : phase === 'counting' ? (
          <Button block disabled>
            개표를 기다리고 있어요
          </Button>
        ) : openBallot ? (
          myChoices ? (
            <>
              <Button block disabled>
                투표를 마쳤어요
              </Button>
              {election.allowRevote && (
                <Button block variant="surface" onClick={start}>
                  다시 투표하기
                </Button>
              )}
            </>
          ) : (
            <Button block disabled={mine.isPending} onClick={start}>
              투표하기
            </Button>
          )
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
          <Button block disabled={issue.isPending || !seal || !!seal.problem} onClick={start}>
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
