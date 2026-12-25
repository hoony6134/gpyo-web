import { useState } from 'react';

import { Link } from '@tanstack/react-router';

import {
  AdminHeader,
  Button,
  Card,
  Notice,
  Pill,
  ProgressBar,
  SectionTitle,
  TextArea,
  buttonClass,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { cn, formatDateTime, formatNumber, formatPct } from '@/common/utils';
import {
  type ElectionAction,
  useAdminStatus,
  useElectionAction,
  useSetTrustees,
} from '@/features/admin/viewmodels';
import { phaseOf, quorumPctOf, statusBadge, useElection } from '@/features/election';

import { StatTile } from '../components';

const headline: Record<string, string> = {
  DRAFT: '위원을 지정하고 확정해 주세요',
  ROSTER_REVIEW: '명부를 확인하고 확정해 주세요',
  FROZEN: '투표 시작을 기다리고 있어요',
  OPEN: '투표가 진행 중이에요',
  EXTENDED: '연장 투표가 진행 중이에요',
  CLOSED: '개표를 시작할 수 있어요',
  TALLY_READY: '부분 복호화를 모으고 있어요',
  TALLIED: '결과를 공표할 수 있어요',
  PUBLISHED: '결과가 공표됐어요',
  CONFIRMED: '결과가 확정됐어요',
};

export function MonitorPage({ id }: MonitorPage.Props) {
  const electionQuery = useElection(id);
  const statusQuery = useAdminStatus(id);
  const action = useElectionAction(id);
  const setTrustees = useSetTrustees(id);
  const [userIds, setUserIds] = useState('');
  const detail = electionQuery.data;
  const status = statusQuery.data;

  if (!detail)
    return (
      <>
        <AdminHeader title="진행 현황" />
        <Card tone="admin">
          {electionQuery.isError ? (
            <span className="text-negative text-sm font-semibold">
              {errorMessage(electionQuery.error)}
            </span>
          ) : (
            <span className="text-ink-2 text-sm">불러오는 중이에요.</span>
          )}
        </Card>
      </>
    );

  const badge = statusBadge(detail.status);
  const phase = phaseOf(detail.status);
  const draft = detail.status === 'DRAFT' || detail.status === 'ROSTER_REVIEW';
  const quorum = quorumPctOf(detail.rules);
  const pct = status?.electorate ? (status.issued / status.electorate) * 100 : null;
  const errorPct =
    status && status.issued > 0
      ? (Math.abs(status.issued - status.ballots) / status.issued) * 100
      : null;
  const trustees = status?.trustees ?? [];
  const keysReady = trustees.length > 0 && trustees.every((t) => t.keySubmitted);
  const run = (a: ElectionAction, question: string) => {
    if (window.confirm(question)) action.mutate(a);
  };

  return (
    <>
      <AdminHeader
        eyebrow={`${detail.election.title ?? '선거'} · ${formatDateTime(detail.opensAt)} – ${formatDateTime(detail.closesAt)}`}
        title={headline[detail.status] ?? badge.label}
        actions={
          <>
            <Pill tone={badge.tone}>{badge.label}</Pill>
            {detail.turnoutVisibility !== 'NONE' && (
              <Link
                to="/elections/$id/turnout"
                params={{ id }}
                className={buttonClass({ variant: 'secondary', size: 'sm' })}
              >
                공개 투표율 페이지
              </Link>
            )}
          </>
        }
      />
      {statusQuery.isError && <Notice tone="negative">{errorMessage(statusQuery.error)}</Notice>}
      {action.isError && <Notice tone="negative">{errorMessage(action.error)}</Notice>}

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
                  투표권 발급{' '}
                  {status && (
                    <span className="text-ink-2 font-medium">
                      {formatNumber(status.issued)}
                      {status.electorate ? ` / ${formatNumber(status.electorate)}` : ''}
                    </span>
                  )}
                </span>
                {pct !== null && (
                  <span
                    className={cn(
                      'font-bold',
                      quorum !== null && pct < quorum ? 'text-warning' : 'text-positive',
                    )}
                  >
                    {formatPct(pct)}
                    {quorum !== null && (pct >= quorum ? ' · 충족' : ' · 미달')}
                  </span>
                )}
              </div>
              <ProgressBar value={pct ?? 0} threshold={quorum ?? undefined} label="투표율" />
            </div>
          )}
          <div className="grid grid-cols-3 gap-3 max-[520px]:grid-cols-1">
            <StatTile label="전체 투표율" value={pct !== null ? formatPct(pct) : '—'} />
            <StatTile
              label="발급 / 제출"
              value={
                status ? `${formatNumber(status.issued)} / ${formatNumber(status.ballots)}` : '—'
              }
            />
            <StatTile label="오차" value={errorPct !== null ? formatPct(errorPct) : '—'} />
          </div>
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
          <Card tone="admin" as="section" className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <SectionTitle>개표 위원</SectionTitle>
              <span className="text-ink-2 text-sm font-semibold">
                키 {trustees.filter((t) => t.keySubmitted).length} / {trustees.length}
              </span>
            </div>
            {trustees.length === 0 && (
              <span className="text-ink-2 text-sm">아직 지정하지 않았어요.</span>
            )}
            {trustees.map((t) => (
              <div key={t.userId} className="flex items-center gap-3">
                <span className="bg-accent-soft text-accent-strong flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold">
                  {t.index + 1}
                </span>
                <span className="min-w-0 flex-1 text-[15px] font-semibold">
                  {t.name ?? t.userId}
                </span>
                <Pill tone={t.keySubmitted ? 'positive' : 'neutral'}>
                  {t.keySubmitted ? '키 제출함' : '키 대기'}
                </Pill>
              </div>
            ))}
            {draft && (
              <>
                <TextArea
                  rows={2}
                  value={userIds}
                  onChange={(e) => setUserIds(e.target.value)}
                  aria-label="개표 위원의 사용자 ID"
                  placeholder="개표 위원의 사용자 ID (쉼표나 줄바꿈으로 구분)"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={setTrustees.isPending || !userIds.trim()}
                  onClick={() =>
                    setTrustees.mutate(
                      userIds
                        .split(/[\s,]+/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                      { onSuccess: () => setUserIds('') },
                    )
                  }
                >
                  위원 지정
                </Button>
                {setTrustees.isError && (
                  <Notice tone="negative">{errorMessage(setTrustees.error)}</Notice>
                )}
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  운영자는 위원이 될 수 없어요. 위원 전원이 있어야 개표할 수 있어요.
                </span>
              </>
            )}
            <Link
              to="/elections/$id/trustee"
              params={{ id }}
              className="text-accent text-sm font-semibold no-underline"
            >
              내가 위원이라면: 키 화면으로
            </Link>
          </Card>

          <Card tone="admin" as="section" className="flex flex-col gap-3">
            <SectionTitle>다음 단계</SectionTitle>
            {draft && (
              <>
                <Button
                  size="sm"
                  disabled={!keysReady || action.isPending}
                  onClick={() =>
                    run('freeze', '확정하면 설정과 명부를 바꿀 수 없어요. 확정할까요?')
                  }
                >
                  설정과 명부 확정
                </Button>
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  {keysReady
                    ? '확정하면 명부를 고정하고 투표함에 선거를 등록해요.'
                    : '위원 전원이 공개키를 내야 확정할 수 있어요.'}
                </span>
              </>
            )}
            {phase === 'open' && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={action.isPending}
                  onClick={() => run('close', '지금 투표를 끝낼까요? 되돌릴 수 없어요.')}
                >
                  조기 종료
                </Button>
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  설정에서 허용한 경우에만 돼요. 연장과 미개표 종결은 준비 중이에요.
                </span>
              </>
            )}
            {detail.status === 'FROZEN' && (
              <span className="text-ink-2 text-sm">
                {formatDateTime(detail.opensAt)}에 자동으로 시작돼요.
              </span>
            )}
            {(phase === 'counting' || phase === 'published') && (
              <span className="text-ink-2 text-sm">개표 화면에서 이어서 진행해요.</span>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

export namespace MonitorPage {
  export type Props = { id: string };
}
