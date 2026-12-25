import { Link } from '@tanstack/react-router';

import {
  AdminHeader,
  Button,
  Card,
  CheckBadge,
  Notice,
  Pill,
  SectionTitle,
  buttonClass,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { cn, formatNumber, formatPct } from '@/common/utils';
import { useAdminStatus, useElectionAction } from '@/features/admin/viewmodels';
import {
  type ElectionStatus,
  BoardCheckPanel,
  isRankedContest,
  phaseOf,
  quorumPctOf,
  useElectionInfo,
} from '@/features/election';

import { StatTile, TieBreakCard } from '../components';

type StepState = 'done' | 'current' | 'todo';

const count = (n: number | null | undefined) => (n == null ? '—' : formatNumber(n));

export function TallyPage({ id }: TallyPage.Props) {
  // 게시판 검증에는 확정된 선거 정보(ElectionJson)와 투표함 주소가 필요하다
  const info = useElectionInfo(id).data;
  const statusQuery = useAdminStatus(id);
  const action = useElectionAction(id);
  const status = statusQuery.data;

  const trustees = status?.trustees ?? [];
  const submitted = trustees.filter((t) => t.decryptionSubmitted).length;
  const allIn = trustees.length > 0 && submitted === trustees.length;
  const state = status?.status as ElectionStatus | undefined;
  const closed = !!state && phaseOf(state) !== 'open' && phaseOf(state) !== 'upcoming';
  const tallied = state === 'TALLIED' || state === 'PUBLISHED';
  const published = state === 'PUBLISHED';
  const quorum = quorumPctOf(status?.rules);
  const issued = status?.issued ?? null;
  const ballots = status?.ballots ?? null;
  const electorate = status?.electorate ?? null;
  const pct = issued !== null && electorate ? (issued / electorate) * 100 : null;
  const quorumMet = quorum === null || (pct !== null && pct >= quorum);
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
          : `투표율 ${formatPct(pct)}${quorum === null ? ' · 기준 없음' : ` · 기준 ${formatPct(quorum)} ${quorumMet ? '충족' : '미달'}`}`,
      state: !closed ? 'todo' : quorumMet ? 'done' : 'current',
    },
    {
      title: '개표 위원의 부분 복호화',
      desc: `위원 ${trustees.length}명 전원이 필요해요. 지금 ${submitted}명이 제출했어요.`,
      state: !closed ? 'todo' : allIn ? 'done' : 'current',
    },
    {
      title: '집계',
      desc: action.verifying
        ? `게시판의 표를 하나씩 검증하고 있어요. ${formatNumber(action.verifying.verified)} / ${formatNumber(action.verifying.total)}건을 마쳤어요. 이 화면을 닫지 말아 주세요.`
        : '게시판을 검증한 뒤 합계만 복호화한 결과를 저장해요. 표가 많으면 몇 분 걸릴 수 있어요.',
      state: tallied ? 'done' : closed && allIn ? 'current' : 'todo',
    },
    {
      title: '결과 공표',
      desc: published ? '공표됐어요.' : '공표하면 누구나 결과와 증명을 볼 수 있어요.',
      state: published ? 'done' : tallied ? 'current' : 'todo',
    },
  ];
  const current = steps.find((s) => s.state === 'current');

  return (
    <>
      <AdminHeader
        eyebrow={`${status?.title ?? '선거'} · 개표`}
        title={
          published
            ? '결과를 공표했어요'
            : tallied
              ? '결과를 공표할 수 있어요'
              : closed && allIn
                ? '집계할 수 있어요'
                : !status
                  ? '개표'
                  : closed
                    ? `개표 위원 ${trustees.length - submitted}명이 더 필요해요`
                    : '아직 투표 중이에요'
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

      <div className="flex flex-wrap items-start gap-6 max-[760px]:gap-4">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5 max-[760px]:gap-4">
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
              <Button
                size="sm"
                disabled={current?.title !== '집계' || action.isPending}
                onClick={() => action.mutate('tally')}
              >
                {action.verifying ? '집계하는 중' : '집계하기'}
              </Button>
              <Button
                size="sm"
                variant={current?.title === '결과 공표' ? 'primary' : 'secondary'}
                disabled={current?.title !== '결과 공표' || action.isPending}
                onClick={() => {
                  if (window.confirm('결과를 공표할까요?')) action.mutate('publish');
                }}
              >
                결과 공표
              </Button>
            </div>
          </Card>

          {info?.election && tallied && info.election.contests.some(isRankedContest) && (
            <TieBreakCard id={id} election={info.election} published={published} />
          )}

          <Card tone="admin" as="section" className="flex flex-col gap-4">
            <SectionTitle>오차</SectionTitle>
            <div className="grid grid-cols-3 gap-3 max-[520px]:grid-cols-1">
              <StatTile label="발급 / 제출" value={`${count(issued)} / ${count(ballots)}`} />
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
                label="선거인"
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
          <Card tone="admin" as="section" className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <SectionTitle>개표 위원</SectionTitle>
              <span className="text-ink-2 text-sm font-semibold">
                {submitted} / {trustees.length}
              </span>
            </div>
            <div
              role="img"
              aria-label={`부분 복호화 ${trustees.length}개 중 ${submitted}개 제출됨`}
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
                  {t.decryptionSubmitted ? '제출함' : '기다리는 중'}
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
              위원은 각자 개표 위원 화면에서 맡겨 둔 비밀키를 열어 제출해요. 한 명이라도 키를 잃으면
              개표할 수 없어요.
            </span>
          </Card>
        </aside>
      </div>
    </>
  );
}

export namespace TallyPage {
  export type Props = { id: string };
}
