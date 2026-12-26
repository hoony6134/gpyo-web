import { useState } from 'react';

import { Link, useNavigate } from '@tanstack/react-router';

import {
  AdminHeader,
  Button,
  Card,
  ConfirmDialog,
  Notice,
  PageSkeleton,
  Pill,
  ProgressBar,
  SectionTitle,
  TextArea,
  TextField,
  buttonClass,
  toast,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { cn, formatDateTime, formatNumber, formatPct } from '@/common/utils';
import {
  ACTION_REASON_MAX,
  type ElectionCan,
  approversNeeded,
  keygenStepsDone,
  useAdminStatus,
  titleMatches,
  useAssignTrustees,
  useDeleteDraft,
  useElectionActions,
  useLifecycleAction,
} from '@/features/admin/viewmodels';
import {
  type ElectionStatus,
  ForcedTallyNotice,
  MilestoneList,
  endedNotice,
  isOpenElectorate,
  milestoneProgress,
  milestonesOf,
  phaseOf,
  quorumPctOf,
  shareNote,
  statusBadge,
  visibilityOf,
} from '@/features/election';

import { KeygenStatus, LifecyclePanel, StatTile, VisibilityCard } from '../components';

const headline: Record<string, string> = {
  DRAFT: '위원을 지정하고 확정해 주세요',
  FROZEN: '투표 시작을 기다리고 있어요',
  OPEN: '투표가 진행 중이에요',
  CLOSED: '개표를 시작할 수 있어요',
  TALLIED: '결과를 공표할 수 있어요',
  PUBLISHED: '결과가 공표됐어요',
  CLOSED_UNOPENED: '개표하지 않고 끝난 선거예요',
  CANCELLED: '취소된 선거예요',
  INVALIDATED: '무효로 처리된 선거예요',
};

const count = (n: number | null | undefined) => (n == null ? '—' : formatNumber(n));

export function MonitorPage({ id, userId, can }: MonitorPage.Props) {
  const statusQuery = useAdminStatus(id);
  const freeze = useLifecycleAction(id);
  const actions = useElectionActions(id, can.actions);
  const assign = useAssignTrustees(id);
  const [studentIds, setStudentIds] = useState('');
  const [freezing, setFreezing] = useState(false);
  const [freezeNote, setFreezeNote] = useState('');
  const navigate = useNavigate();
  const discard = useDeleteDraft(id);
  const [discarding, setDiscarding] = useState(false);
  const [typedTitle, setTypedTitle] = useState('');
  const status = statusQuery.data;

  if (!status)
    return (
      <>
        <AdminHeader title="진행 현황" />
        <Card tone="admin">
          {statusQuery.isError ? (
            <span className="text-negative text-sm font-semibold">
              {errorMessage(statusQuery.error)}
            </span>
          ) : (
            <PageSkeleton />
          )}
        </Card>
      </>
    );

  const state = status.status as ElectionStatus;
  const badge = statusBadge(state);
  const phase = phaseOf(state);
  const draft = state === 'DRAFT';
  const quorum = quorumPctOf(status.rules);
  const { issued, ballots, trustees } = status;
  // 명부 없는 선거: 분모는 관리자가 적은 전체 학생 수이고, 투표율은 무효 처리한 참여자를 뺀 수로 계산한다
  const openElectorate = isOpenElectorate(status);
  const electorate =
    status.electorate ?? (openElectorate ? (status.electorateTotal ?? null) : null);
  const invalid = status.invalid ?? 0;
  const counted = issued === null ? null : (status.valid ?? issued);
  const pct = counted !== null && electorate && !draft ? (counted / electorate) * 100 : null;
  const errorPct =
    issued !== null && ballots !== null && issued > 0
      ? (Math.abs(issued - ballots) / issued) * 100
      : null;
  // 기명투표는 표를 암호화하지 않으므로 개표 위원이 없다
  const openBallot = status.ballotType === 'OPEN';
  // 문턱 방식(실험 기능)에서는 위원들이 키 절차를 끝내야 확정할 수 있다
  const threshold = !openBallot && status.keyMode?.mode === 'THRESHOLD';
  const keysReady =
    openBallot ||
    (threshold
      ? status.keygen?.stage === 'complete'
      : trustees.length > 0 && trustees.every((t) => t.keySubmitted));
  const iAmTrustee = trustees.some((t) => t.userId === userId);
  // 전원 방식에서 위원이 한 명이면 그 한 사람이 선거 비밀키를 통째로 가진다: 혼자서 표를 하나씩 열 수 있다
  const soleTrustee = !openBallot && !threshold && trustees.length === 1;
  const soleTrusteeWarning =
    '개표 위원이 한 명뿐이에요. 그 위원은 혼자서 표를 하나씩 열어 볼 수 있어서, 비밀투표가 그 한 사람에게만 달려 있게 돼요. 서로 다른 사람 두 명 이상을 지정해 주세요.';
  const extensions = status.extensions ?? [];
  const ended = endedNotice(state);
  const milestones =
    counted !== null && electorate
      ? milestoneProgress(milestonesOf(status.rules), electorate, counted)
      : [];
  // 확정에 다른 관리자의 승인이 필요한 초안: 지금은 요청만 남고, 승인이 차면 그때 확정된다
  const freezeNeed = draft ? approversNeeded(status, 'FREEZE') : 0;
  const freezeWaiting = draft
    ? (actions.data ?? []).find((a) => a.kind === 'FREEZE' && a.status === 'PENDING')
    : undefined;
  const forced = status.forcedTally ?? null;
  const closeDiscard = () => {
    setDiscarding(false);
    setTypedTitle('');
  };

  return (
    <>
      <AdminHeader
        eyebrow={
          <>
            {status.title}
            <br />
            {formatDateTime(status.opensAt)}부터 {formatDateTime(status.closesAt)}까지
          </>
        }
        title={
          // 마감했지만 개표 기준에 못 미쳤으면 개표가 아니라 연장이나 미개표 종결이 다음 일이다
          state === 'CLOSED' && status.quorumMet === false && !forced
            ? '개표 기준에 못 미쳤어요'
            : freezeWaiting
              ? '확정 승인을 기다리고 있어요'
              : draft && openBallot
                ? '설정을 확인하고 확정해 주세요'
                : (headline[state] ?? badge.label)
        }
        actions={
          <>
            <Pill tone={badge.tone}>{badge.label}</Pill>
            {status.turnoutVisibility !== 'NONE' && !draft && (
              <Link
                to="/elections/$id/turnout"
                params={{ id }}
                className={buttonClass({ variant: 'secondary', size: 'sm' })}
              >
                {shareNote(visibilityOf(status), status.turnoutVisibility, openElectorate)
                  ? '투표율 페이지'
                  : '공개 투표율 페이지'}
              </Link>
            )}
          </>
        }
      />
      {statusQuery.isError && <Notice tone="negative">{errorMessage(statusQuery.error)}</Notice>}
      {freeze.isError && <Notice tone="negative">{errorMessage(freeze.error)}</Notice>}
      <ForcedTallyNotice forced={forced} status={state} quorumPct={quorum} />
      {ended && (
        <Notice tone="warning">
          {ended.lead}
          {status.endedReason ? ` 사유: ${status.endedReason}` : ''}
        </Notice>
      )}
      {status.electorateEmpty && (
        <Notice tone="warning">
          선거인 명부가 비어 있어요. 명부를 다시 채우기 전에는 시작 시각이 지나도 투표가 열리지
          않아요.
        </Notice>
      )}
      {extensions.length > 0 && (
        <Notice tone="accent">
          투표 기간을 {extensions.length}번 연장했어요. 처음 정한 종료 시각은{' '}
          {formatDateTime(extensions[0].previousClosesAt)}이었어요.
        </Notice>
      )}
      {!draft && !openBallot && status.frozenAt !== null && status.boxStatus === null && (
        <Notice tone="warning">
          투표함에서 표 수를 읽지 못했어요. 잠시 뒤 다시 확인해 주세요.
        </Notice>
      )}

      <div className="flex flex-wrap items-start gap-6 max-[760px]:gap-4">
        <Card tone="admin" as="section" className="flex flex-[999_1_480px] flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionTitle>
              {quorum === null ? '투표율' : `개표 기준 (투표율 ${formatPct(quorum)})`}
            </SectionTitle>
            {quorum !== null && (
              <span className="text-ink-2 flex items-center gap-1.5 text-[13px]">
                <span className="bg-track-quorum h-1.5 w-4 rounded-full" />
                기준 구간
              </span>
            )}
          </div>
          {phase === 'upcoming' ? (
            <span className="text-ink-2 text-sm">투표가 시작되면 보여요.</span>
          ) : (
            <div className="flex flex-col gap-2.5">
              <div className="flex justify-between gap-3 text-sm">
                <span className="font-semibold">
                  {openBallot ? '투표한 사람' : '투표권 발급'}{' '}
                  <span className="text-ink-2 font-medium">
                    {count(issued)} / {count(electorate)}
                  </span>
                </span>
                {pct !== null && (
                  <span
                    className={cn(
                      'font-bold',
                      quorum !== null && pct < quorum ? 'text-warning' : 'text-positive',
                    )}
                  >
                    {formatPct(pct)}
                    {quorum !== null && (pct >= quorum ? ', 충족' : ', 미달')}
                  </span>
                )}
              </div>
              <ProgressBar
                value={pct ?? 0}
                threshold={quorum ?? undefined}
                marks={milestones.map((m) => m.percent)}
                label="투표율"
              />
              <MilestoneList milestones={milestones} className="mt-1" />
            </div>
          )}
          <div className="grid grid-cols-3 gap-3 max-[520px]:grid-cols-1">
            <StatTile
              label={openElectorate ? '전체 학생 수' : '선거인'}
              value={electorate === null ? '확정하면 정해져요' : `${formatNumber(electorate)}명`}
            />
            <StatTile
              label={openBallot ? '투표한 사람 / 표' : '발급 / 제출'}
              value={`${count(issued)} / ${count(ballots)}`}
            />
            <StatTile label="오차" value={errorPct !== null ? formatPct(errorPct) : '—'} />
          </div>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            {openBallot
              ? '기명투표라서 표를 낸 사람 수와 표 수를 그대로 세요.'
              : '발급은 투표권을 받은 사람 수, 제출은 투표함에 들어온 기록 수예요.'}
          </span>
          {openElectorate && (
            <span className="text-ink-2 text-[13px] leading-[18px] break-words">
              명부 없이 로그인한 모든 사용자가 참여하는 선거예요.
              {status.electorateNote ? ` 전체 학생 수의 출처: ${status.electorateNote}` : ''}
              {invalid > 0
                ? ` 무효 처리한 참여자가 ${formatNumber(invalid)}명 있어서, 투표율은 유효 참여 ${formatNumber(counted ?? 0)}명으로 계산해요.`
                : ''}
            </span>
          )}
          {status.excluded ? (
            <span className="text-ink-2 text-[13px] leading-[18px]">
              확정한 뒤에 제외한 선거인이 {formatNumber(status.excluded)}명 있어요.
            </span>
          ) : null}
          {(phase === 'counting' || phase === 'published') && (
            <Link
              to="/admin/elections/$id/tally"
              params={{ id }}
              className={buttonClass({ variant: 'secondary', size: 'sm', className: 'self-start' })}
            >
              개표로 이동
            </Link>
          )}
        </Card>

        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-5 max-[760px]:gap-4">
          {draft && (can.edit || can.cancel) && (
            <Card tone="admin" as="section" className="flex flex-col gap-3">
              <SectionTitle>초안</SectionTitle>
              <span className="text-ink-2 text-sm leading-[21px]">
                {threshold
                  ? '확정하기 전에는 언제든 설정을 고치거나 초안을 파기할 수 있어요. 개표 위원이 키 절차를 어디까지 했는지와는 상관없어요.'
                  : '확정하기 전에는 언제든 설정을 고치거나 초안을 파기할 수 있어요. 개표 위원이 공개키를 냈는지와는 상관없어요.'}
              </span>
              <div className="flex flex-wrap gap-2">
                {can.edit && (
                  <Link
                    to="/admin/elections/$id/edit"
                    params={{ id }}
                    className={buttonClass({ variant: 'secondary', size: 'sm' })}
                  >
                    초안 고치기
                  </Link>
                )}
                {can.cancel && (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={discard.isPending}
                    onClick={() => setDiscarding(true)}
                  >
                    {discard.isPending ? '파기하는 중이에요' : '초안 파기'}
                  </Button>
                )}
              </div>
              {discard.isError && <Notice tone="negative">{errorMessage(discard.error)}</Notice>}
            </Card>
          )}
          {openBallot && (
            <Card tone="admin" as="section" className="flex flex-col gap-2">
              <SectionTitle>기명투표</SectionTitle>
              <span className="text-ink-2 text-sm leading-[21px]">
                누가 무엇을 골랐는지 기록되는 투표예요. 표를 암호화하지 않아서 개표 위원을 지정하지
                않아요.
              </span>
            </Card>
          )}
          <Card
            tone="admin"
            as="section"
            className={cn('flex flex-col gap-4', openBallot && 'hidden')}
          >
            <div className="flex items-center justify-between gap-3">
              <SectionTitle>개표 위원</SectionTitle>
              <span className="text-ink-2 text-sm font-semibold">
                {threshold ? '키 절차' : '키'} {trustees.filter((t) => t.keySubmitted).length} /{' '}
                {trustees.length}
              </span>
            </div>
            <KeygenStatus id={id} status={status} draft={draft} canEdit={can.edit} />
            {trustees.length === 0 && (
              <span className="text-ink-2 text-sm">아직 지정하지 않았어요.</span>
            )}
            {trustees.map((t) => (
              <div key={t.userId} className="flex items-center gap-3">
                <span className="bg-accent-soft text-accent-strong flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold">
                  {t.index + 1}
                </span>
                <span className="min-w-0 flex-1 text-[15px] font-semibold break-words">
                  {t.name}
                </span>
                <Pill tone={t.keySubmitted ? 'positive' : 'neutral'}>
                  {threshold
                    ? t.keySubmitted
                      ? '절차 마침'
                      : `3단계 중 ${keygenStepsDone(status, t.index)}단계`
                    : t.keySubmitted
                      ? '키 제출함'
                      : '키 대기'}
                </Pill>
              </div>
            ))}
            {draft && (
              <>
                <TextArea
                  rows={2}
                  value={studentIds}
                  onChange={(e) => setStudentIds(e.target.value)}
                  aria-label="개표 위원의 학번"
                  placeholder="개표 위원의 학번 (쉼표나 줄바꿈으로 구분)"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={assign.isPending || !studentIds.trim()}
                  onClick={() => assign.mutate(studentIds, { onSuccess: () => setStudentIds('') })}
                >
                  {assign.isPending ? '찾는 중' : trustees.length ? '위원 다시 지정' : '위원 지정'}
                </Button>
                {assign.isError && <Notice tone="negative">{errorMessage(assign.error)}</Notice>}
                {assign.isSuccess && assign.data.resubmit.length > 0 && (
                  <Notice tone="warning">
                    {threshold
                      ? '위원이 바뀌어서 키 절차를 처음부터 다시 해야 하는 사람이 있어요: '
                      : '위원 번호가 바뀌어서 공개키를 다시 내야 하는 사람이 있어요: '}
                    {assign.data.resubmit.join(', ')}
                  </Notice>
                )}
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  {threshold
                    ? '적은 순서가 위원 번호예요. 한 번 이상 로그인한 사람만 지정할 수 있어요. 위원이나 순서를 바꾸면 진행하던 키 절차는 버리고, 위원 모두가 처음부터 다시 해요.'
                    : '적은 순서가 위원 번호예요. 한 번 이상 로그인한 사람만 지정할 수 있어요. 다시 지정해도 번호가 그대로인 위원이 낸 공개키는 남아요. 번호가 바뀐 위원과 새로 들어온 위원은 공개키를 내야 해요.'}
                </span>
              </>
            )}
            {iAmTrustee && (
              <Link
                to="/elections/$id/trustee"
                params={{ id }}
                className="text-accent text-sm font-semibold no-underline"
              >
                내 개표 위원 화면으로
              </Link>
            )}
          </Card>

          <Card tone="admin" as="section" className="flex flex-col gap-3">
            <SectionTitle>다음 단계</SectionTitle>
            {freezeWaiting && (
              <Notice tone="accent">
                확정 요청이 승인을 기다리고 있어요. 다른 관리자{' '}
                {freezeWaiting.requiredApprovals - freezeWaiting.approvalCount}명이 더 승인하면
                확정돼요. 그 전에 초안이나 개표 위원을 바꾸면 요청이 끝나서 다시 요청해야 해요.
              </Notice>
            )}
            {draft && can.freeze && !freezeWaiting && (
              <>
                <Button
                  size="sm"
                  disabled={!keysReady || freeze.isPending}
                  onClick={() => {
                    setFreezeNote('');
                    setFreezing(true);
                  }}
                >
                  {freeze.isPending
                    ? freezeNeed > 0
                      ? '요청하는 중이에요'
                      : '확정하는 중'
                    : `${openElectorate ? '설정 확정' : '설정과 명부 확정'}${freezeNeed > 0 ? ' 요청' : ''}`}
                </Button>
                {freezeNeed > 0 && (
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    다른 관리자 {freezeNeed}명이 승인해야 확정돼요.
                  </span>
                )}
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  {keysReady
                    ? openElectorate
                      ? openBallot
                        ? '확정하면 설정과 전체 학생 수를 고정해요.'
                        : '확정하면 설정과 전체 학생 수를 고정하고 투표함에 선거를 등록해요.'
                      : openBallot
                        ? '확정하면 설정과 명부를 고정해요.'
                        : '확정하면 명부를 고정하고 투표함에 선거를 등록해요.'
                    : threshold
                      ? status.keygen?.stage === 'aborted'
                        ? '키 절차가 무효가 됐어요. 다시 시작해서 위원 전원이 마쳐야 확정할 수 있어요.'
                        : '위원 전원이 키 절차를 마쳐야 확정할 수 있어요.'
                      : '위원 전원이 공개키를 내야 확정할 수 있어요.'}
                </span>
              </>
            )}
            {draft && soleTrustee && <Notice tone="warning">{soleTrusteeWarning}</Notice>}
            {draft && !can.freeze && !freezeWaiting && (
              <span className="text-ink-2 text-sm">확정은 선거 관리자가 해요.</span>
            )}
            {phase === 'open' && (
              <span className="text-ink-2 text-sm">
                {formatDateTime(status.closesAt)}에 자동으로 끝나요.
              </span>
            )}
            {state === 'FROZEN' && (
              <span className="text-ink-2 text-sm">
                {formatDateTime(status.opensAt)}에 자동으로 시작돼요.
              </span>
            )}
            {(phase === 'counting' || phase === 'published') && (
              <span className="text-ink-2 text-sm">개표 화면에서 이어서 진행해요.</span>
            )}
            {phase === 'ended' && (
              <span className="text-ink-2 text-sm">끝난 선거예요. 더 할 일이 없어요.</span>
            )}
          </Card>
          <VisibilityCard id={id} status={status} canEdit={can.edit} />
          <LifecyclePanel id={id} status={status} can={can} />
        </div>
      </div>
      <ConfirmDialog
        open={freezing}
        title={
          freezeNeed > 0
            ? '확정 승인을 요청할까요?'
            : openElectorate
              ? '설정을 확정할까요?'
              : '설정과 명부를 확정할까요?'
        }
        description={
          openElectorate
            ? '확정하면 문항과 규칙, 전체 학생 수를 바꿀 수 없어요. 투표가 시작되면 로그인한 사람은 누구나 한 번 투표할 수 있어요.'
            : threshold
              ? '확정하면 문항과 규칙, 개표에 필요한 위원 수를 바꿀 수 없어요. 선거인 명부는 투표가 시작되기 전까지만 고칠 수 있어요. 위원들이 각자 화면의 선거 공개키를 서로 견줘 모두 같다고 확인했을 때만 확정해 주세요.'
              : openBallot
                ? '확정하면 문항과 규칙을 바꿀 수 없어요. 선거인 명부는 투표가 시작되기 전까지만 고칠 수 있어요.'
                : '확정하면 문항과 규칙, 개표 위원의 키를 바꿀 수 없어요. 선거인 명부는 투표가 시작되기 전까지만 고칠 수 있어요. 확정한 뒤에는 선거 안내 화면에 보이는 선거 공개키와 선거 지문을 공고해 주세요.'
        }
        confirmLabel={freezeNeed > 0 ? '요청하기' : '확정하기'}
        onCancel={() => setFreezing(false)}
        onConfirm={() => {
          setFreezing(false);
          freeze.mutate({ kind: 'FREEZE', reason: freezeNote });
        }}
      >
        {soleTrustee && <Notice tone="warning">{soleTrusteeWarning}</Notice>}
        {freezeNeed > 0 && (
          <label className="flex flex-col gap-1.5">
            <span className="text-ink-2 text-[13px] leading-[18px]">
              다른 관리자 {freezeNeed}명이 승인하면 그때 확정돼요. 72시간 안에 승인이 차지 않으면
              없던 일이 돼요.
            </span>
            <span className="mt-1.5 text-sm font-semibold">승인할 사람에게 남길 말 (선택)</span>
            <TextArea
              rows={2}
              maxLength={ACTION_REASON_MAX}
              value={freezeNote}
              onChange={(e) => setFreezeNote(e.target.value)}
            />
          </label>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={discarding}
        tone="danger"
        title="이 초안을 파기할까요?"
        description={
          threshold
            ? '문항과 설정, 지정한 개표 위원과 키 절차의 기록이 모두 지워지고 되살릴 수 없어요. 명단은 그대로 남아요.'
            : '문항과 설정, 지정한 개표 위원과 위원이 낸 공개키가 모두 지워지고 되살릴 수 없어요. 명단은 그대로 남아요.'
        }
        confirmLabel="초안 파기"
        confirmDisabled={!titleMatches(typedTitle, status.title)}
        onCancel={closeDiscard}
        onConfirm={() => {
          closeDiscard();
          discard.mutate(undefined, {
            onSuccess: () => {
              toast('초안을 파기했어요.');
              void navigate({ to: '/admin/elections' });
            },
          });
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold break-words">
            계속하려면 선거 제목 “{status.title}”을 그대로 적어 주세요.
          </span>
          <TextField
            aria-label="파기할 선거 제목"
            autoComplete="off"
            value={typedTitle}
            onChange={(e) => setTypedTitle(e.target.value)}
          />
        </label>
      </ConfirmDialog>
    </>
  );
}

export namespace MonitorPage {
  export type Props = { id: string; userId: string; can: ElectionCan };
}
