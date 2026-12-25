import { Link } from '@tanstack/react-router';

import { AdminHeader, Card, Pill, SectionTitle, buttonClass } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatNumber, formatPct, formatShort } from '@/common/utils';
import { type AdminStatus, useAdminStatuses } from '@/features/admin/viewmodels';
import {
  type ElectionStatus,
  type ElectionSummary,
  phaseOf,
  statusBadge,
  useElections,
} from '@/features/election';

import { AdminTable, Td } from '../components';

const todoOf = (status: ElectionStatus, openBallot = false): string | null => {
  switch (status) {
    case 'DRAFT':
      // 기명투표에는 개표 위원이 없다
      return openBallot ? '확정' : '위원 지정과 확정';
    case 'CLOSED':
      return '개표';
    case 'TALLIED':
      return '결과 공표';
    case 'PUBLISHED':
      return '개표 기록';
    default:
      return null;
  }
};

// 명부 없는 선거는 무효 처리한 참여자를 뺀 유효 참여 수로 계산한다
const turnoutOf = (s: AdminStatus | undefined) =>
  s && s.electorate && s.issued !== null ? ((s.valid ?? s.issued) / s.electorate) * 100 : null;

export function DashboardPage({ version }: DashboardPage.Props) {
  const { data, isPending, isError, error } = useElections();
  // 목록에는 내가 선거인이거나 개표 위원일 뿐인 선거도 섞여 온다. 진행 현황은 관리 권한이 있는 선거만 볼 수 있다.
  const list = (data ?? []).filter((e) => e.canManage);
  const statuses = useAdminStatuses(list.map((e) => e.id));

  const open = list.filter((e) => phaseOf(e.status) === 'open');
  const totals = open.reduce(
    (acc, e) => {
      const s = statuses.get(e.id);
      return s?.electorate && s.issued !== null
        ? {
            issued: acc.issued + (s.valid ?? s.issued),
            electorate: acc.electorate + s.electorate,
          }
        : acc;
    },
    { issued: 0, electorate: 0 },
  );
  // 아직 확정하지 않은 선거에서 공개키를 기다리는 위원
  const trustees = list
    .filter((e) => e.status === 'DRAFT')
    .flatMap((e) => statuses.get(e.id)?.trustees ?? []);
  const waitingTally = list.filter((e) => e.status === 'CLOSED');

  return (
    <>
      <AdminHeader
        title="선거 관리"
        actions={
          <Link to="/admin/elections/new" className={buttonClass({ size: 'sm' })}>
            새 선거 만들기
          </Link>
        }
      />

      {waitingTally.length > 0 && (
        <Card
          tone="admin"
          className="bg-warning-soft flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex min-w-0 flex-col gap-[7px]">
            <span className="text-warning-ink text-base font-bold">
              마감된 선거 {waitingTally.length}개가 개표를 기다리고 있어요
            </span>
            <span className="text-warning-ink text-sm leading-5">
              개표 위원 전원이 부분 복호화를 내야 집계할 수 있어요.
            </span>
          </div>
          <Link
            to="/admin/elections/$id/tally"
            params={{ id: waitingTally[0].id }}
            className={buttonClass({ variant: 'surface', size: 'sm' })}
          >
            개표로 이동
          </Link>
        </Card>
      )}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4 max-[760px]:grid-cols-2 max-[760px]:gap-3">
        <StatCard label="진행 중인 선거" value={formatNumber(open.length)}>
          전체 {formatNumber(list.length)}개
        </StatCard>
        <StatCard
          label="전체 투표율"
          value={totals.electorate ? formatPct((totals.issued / totals.electorate) * 100) : '—'}
        >
          {totals.electorate
            ? `${formatNumber(totals.issued)} / ${formatNumber(totals.electorate)}명`
            : '진행 중인 선거가 없어요'}
        </StatCard>
        <StatCard label="개표를 기다리는 선거" value={formatNumber(waitingTally.length)}>
          마감 후 위원 전원의 복호화가 필요해요
        </StatCard>
        <StatCard
          label="초안의 위원 공개키"
          value={
            trustees.length
              ? `${trustees.filter((t) => t.keySubmitted).length} / ${trustees.length}`
              : '—'
          }
        >
          전원이 내야 확정할 수 있어요
        </StatCard>
      </div>

      <Card tone="admin" as="section" className="flex flex-col gap-4">
        <SectionTitle>선거</SectionTitle>
        {isPending ? (
          <p className="text-ink-2 m-0 text-sm">불러오는 중이에요.</p>
        ) : isError ? (
          <p className="text-negative m-0 text-sm font-semibold">{errorMessage(error)}</p>
        ) : list.length === 0 ? (
          <p className="text-ink-2 m-0 text-sm">아직 선거가 없어요.</p>
        ) : (
          <AdminTable head={['선거', '상태', '기간', '투표율', '할 일']}>
            {list.map((e) => (
              <ElectionRow key={e.id} election={e} status={statuses.get(e.id)} />
            ))}
          </AdminTable>
        )}
      </Card>
      <p className="text-ink-2 m-0 text-[13px]">배포 버전 v{version}</p>
    </>
  );
}

function ElectionRow({ election: e, status }: { election: ElectionSummary; status?: AdminStatus }) {
  const badge = statusBadge(e.status);
  const phase = phaseOf(e.status);
  const pct = turnoutOf(status);
  const todo = todoOf(e.status, e.ballotType === 'OPEN');
  const tally = todo === '개표' || todo === '결과 공표' || todo === '개표 기록';
  return (
    <tr>
      <Td header className="w-[30%]">
        <Link
          to="/admin/elections/$id"
          params={{ id: e.id }}
          className="text-ink no-underline hover:underline"
        >
          {e.title}
        </Link>
      </Td>
      <Td className="w-[14%]">
        <Pill tone={badge.tone}>{badge.label}</Pill>
      </Td>
      <Td className="w-[24%]">
        {phase === 'published'
          ? `${formatShort(e.closesAt)} 종료`
          : `${formatShort(e.opensAt)} – ${formatShort(e.closesAt)}`}
      </Td>
      <Td className="w-[16%]">
        {phase === 'upcoming' ? (
          <span className="text-ink-2">시작 전</span>
        ) : pct !== null ? (
          <b>{formatPct(pct)}</b>
        ) : status && status.issued !== null ? (
          `${formatNumber(status.issued)}명`
        ) : (
          <span className="text-ink-2">—</span>
        )}
      </Td>
      <Td className="w-[16%]">
        {todo ? (
          <Link
            to={tally ? '/admin/elections/$id/tally' : '/admin/elections/$id'}
            params={{ id: e.id }}
            className="text-accent font-semibold no-underline"
          >
            {todo}
          </Link>
        ) : (
          <span className="text-ink-2">없음</span>
        )}
      </Td>
    </tr>
  );
}

function StatCard({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: React.ReactNode;
}) {
  return (
    <Card tone="admin" className="flex flex-col gap-2.5 max-[760px]:p-[18px]">
      <span className="text-ink-2 text-sm">{label}</span>
      <span className="text-[30px] leading-9 font-bold tracking-[-0.5px]">{value}</span>
      <span className="text-ink-2 text-[13px]">{children}</span>
    </Card>
  );
}

export namespace DashboardPage {
  export type Props = { version: string };
}
