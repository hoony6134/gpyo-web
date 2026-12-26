import { type ReactNode, useState } from 'react';

import { Link } from '@tanstack/react-router';

import {
  Button,
  Card,
  CenterState,
  ConfirmDialog,
  LogoMark,
  Pill,
  VoterShell,
  buttonClass,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime, formatDeadline, formatNumber } from '@/common/utils';
import {
  type ElectionSummary,
  electorateWord,
  isOpenBallot,
  isOpenElectorate,
  clearLocalVotes,
  localReceiptOf,
  phaseOf,
  statusBadge,
  unspentTokenCount,
  useElections,
  usePurgeEndedTokens,
  useTurnouts,
} from '@/features/election/viewmodels';

import { OrgName, QuorumMeter } from '../components';

export function HomePage({ userName, canManage, onLogout }: HomePage.Props) {
  const { data, isPending, isError, error } = useElections();
  const turnouts = useTurnouts(data);
  const [asking, setAsking] = useState(false);
  usePurgeEndedTokens(data);
  const unspent = asking ? unspentTokenCount() : 0;

  const list = data ?? [];
  const open = list.filter((e) => phaseOf(e.status) === 'open');
  // 기명투표는 이 기기에 검증 코드가 남지 않는다. 서버가 알려 준 투표 시각으로 판단한다.
  const voted = (e: ElectionSummary) =>
    isOpenBallot(e) ? e.tokenIssuedAt !== null : !!localReceiptOf(e.id);
  const todo = open.filter((e) => e.eligible && !voted(e));
  const done = open.filter((e) => !todo.includes(e));
  // 초안은 개표 위원·관리자에게만 목록에 오고, 투표 화면에는 아직 보여 줄 것이 없다
  const rest = list.filter((e) => phaseOf(e.status) !== 'open' && e.status !== 'DRAFT');
  const ineligible = list.find(
    (e) =>
      !e.eligible &&
      e.status !== 'DRAFT' &&
      phaseOf(e.status) !== 'published' &&
      phaseOf(e.status) !== 'ended',
  );
  // 개표 위원으로 지정된 선거. 공표 전까지 할 일(공개키 제출, 부분 복호화)이 있다.
  const asTrustee = list.filter(
    (e) => e.trustee && e.status !== 'PUBLISHED' && phaseOf(e.status) !== 'ended',
  );
  // 내게 온 선거가 하나도 없으면 빈 화면 대신 투표를 만들어 보라고 권한다
  const empty = !isPending && !isError && list.length === 0;

  return (
    <VoterShell tone="grouped" as="main">
      <div className="flex items-center justify-between gap-3">
        <span className="flex shrink-0 items-center gap-2">
          <LogoMark size={28} />
          <span className="text-[19px] font-bold tracking-[-0.3px]">선거관리시스템</span>
        </span>
        <span className="bg-surface flex h-9 min-w-0 items-center gap-2 rounded-full py-1 pr-3.5 pl-1">
          <span
            aria-hidden
            className="bg-accent-soft text-accent-strong flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold"
          >
            {userName.slice(0, 1)}
          </span>
          <span className="text-ink-soft min-w-0 truncate text-sm font-semibold">{userName}님</span>
        </span>
      </div>
      <nav aria-label="바로 가기" className="mt-5 flex gap-2">
        <QuickLink to="/create" label="투표 만들기">
          <path d="M10 4.5v11M4.5 10h11" />
        </QuickLink>
        <QuickLink to="/verify" label="내 표 확인">
          <path d="M4.5 10.5l3.5 3.5 7.5-8" />
        </QuickLink>
        {canManage && (
          <QuickLink to="/admin" label="관리">
            <path d="M4 6h12M4 10h12M4 14h12" />
            <circle cx="8" cy="6" r="1.6" fill="var(--color-surface)" />
            <circle cx="13" cy="10" r="1.6" fill="var(--color-surface)" />
            <circle cx="7" cy="14" r="1.6" fill="var(--color-surface)" />
          </QuickLink>
        )}
      </nav>
      {empty ? (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <img src="/img/clay_empty.svg" alt="" width={120} height={120} className="block" />
          <h1 className="m-0 mt-4 text-[22px] leading-[30px] font-bold tracking-[-0.4px]">
            아직 열린 투표가 없어요
          </h1>
          <p className="text-ink-2 m-0 mt-2 text-[15px] leading-[22px]">
            내가 선거인인 투표가 열리면 여기에 보여요.
            <br />
            동아리나 모임의 투표를 직접 만들 수도 있어요.
          </p>
          <Link to="/create" className={buttonClass({ size: 'md', className: 'mt-6 px-7' })}>
            투표 만들기
          </Link>
        </div>
      ) : (
        <h1 className="m-0 mt-7 text-[26px] leading-[35px] font-bold tracking-[-0.5px]">
          지금 참여할 수 있는
          <br />
          {todo.length > 0 ? `투표가 ${todo.length}개 있어요` : '투표가 없어요'}
        </h1>
      )}

      {isPending && <CenterState loading />}
      {isError && <CenterState title="불러오지 못했어요" description={errorMessage(error)} />}

      {open.length > 0 && (
        <div className="mt-6 flex flex-col gap-4">
          {todo.map((e) => {
            const turnout = turnouts.get(e.id);
            return (
              <Card key={e.id} className="flex flex-col gap-[18px]">
                <div className="flex items-center justify-between gap-3">
                  <Pill tone="accent">진행 중</Pill>
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    {formatDeadline(e.closesAt)} 마감
                  </span>
                </div>
                <div className="flex flex-col gap-[7px]">
                  <OrgName org={e.org} />
                  <span className="text-[19px] leading-[26px] font-bold tracking-[-0.3px]">
                    {e.title}
                  </span>
                  <span className="text-ink-2 text-sm leading-5">
                    {turnout?.electorate !== undefined
                      ? `${electorateWord(e)} ${formatNumber(turnout.electorate)}명, ${ballotLabel(e)}`
                      : ballotLabel(e)}
                    {isOpenElectorate(e) ? ', 로그인한 모든 사용자' : ''}
                    {turnout?.extensions ? ' (마감이 연장됐어요)' : ''}
                  </span>
                </div>
                {turnout && <QuorumMeter turnout={turnout} />}
                <Link
                  to="/elections/$id"
                  params={{ id: e.id }}
                  className={buttonClass({ size: 'md', block: true })}
                >
                  {e.tokenIssuedAt && !isOpenBallot(e) ? '이어서 투표하기' : '투표하러 가기'}
                </Link>
              </Card>
            );
          })}
          {done.map((e) => (
            <Link
              key={e.id}
              to="/elections/$id"
              params={{ id: e.id }}
              className="text-ink no-underline"
            >
              <Card className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-[7px]">
                  <OrgName org={e.org} />
                  <span className="text-base leading-[22px] font-semibold">{e.title}</span>
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    {formatDateTime(e.closesAt)} 마감
                  </span>
                </div>
                {e.eligible ? <Pill tone="positive">투표 완료</Pill> : <Pill>선거권 없음</Pill>}
              </Card>
            </Link>
          ))}
        </div>
      )}

      {asTrustee.length > 0 && (
        <>
          <h2 className="text-ink-2 m-0 mt-7 mb-2.5 text-[15px] font-semibold">개표 위원</h2>
          <Card className="flex flex-col px-5 py-1">
            {asTrustee.map((e) => (
              <Link
                key={e.id}
                to="/elections/$id/trustee"
                params={{ id: e.id }}
                className="border-line text-ink flex items-center justify-between gap-3 border-b py-4 no-underline last:border-b-0"
              >
                <div className="flex min-w-0 flex-col gap-[5px]">
                  <span className="text-base leading-[22px] font-semibold">{e.title}</span>
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    {e.status === 'DRAFT'
                      ? '확정 전에 공개키를 내 주세요'
                      : e.status === 'CLOSED'
                        ? '마감됐어요. 부분 복호화를 내 주세요'
                        : e.status === 'TALLIED'
                          ? '개표가 끝났어요'
                          : `${formatDateTime(e.closesAt)} 마감 뒤에 부분 복호화를 내요`}
                  </span>
                </div>
                <span className="text-accent shrink-0 text-sm font-semibold">위원 화면</span>
              </Link>
            ))}
          </Card>
        </>
      )}

      {rest.length > 0 && (
        <>
          <h2 className="text-ink-2 m-0 mt-7 mb-2.5 text-[15px] font-semibold">예정과 종료</h2>
          <Card className="flex flex-col px-5 py-1">
            {rest.map((e) => (
              <RestRow key={e.id} election={e} />
            ))}
          </Card>
        </>
      )}

      <div className="mt-auto flex flex-col items-center gap-1 pt-8">
        {ineligible && (
          <p className="text-ink-2 m-0 text-center text-[13px] leading-[18px]">
            명부에 내 이름이 없다면{' '}
            <Link
              to="/elections/$id/not-eligible"
              params={{ id: ineligible.id }}
              className="text-accent font-semibold no-underline"
            >
              이의신청
            </Link>
            을 할 수 있어요.
          </p>
        )}
        <Button
          block
          variant="secondary"
          size="sm"
          className="mt-2"
          onClick={() => setAsking(true)}
        >
          로그아웃
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        title="로그아웃할까요?"
        description={
          unspent > 0
            ? '이 기기에 저장된 투표권과 검증 코드를 지워요. 검증 코드는 미리 적어 두세요. 아직 표를 내지 않은 투표권은 다시 받을 수 없어서 남겨 둬요. 여럿이 쓰는 기기라면 먼저 투표를 마쳐 주세요.'
            : '이 기기에 저장된 투표권과 검증 코드를 지워요. 검증 코드는 미리 적어 두세요. 로그아웃한 뒤에는 이 기기에서 표를 고칠 수 없어요.'
        }
        confirmLabel="로그아웃"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          clearLocalVotes();
          onLogout();
        }}
      />
    </VoterShell>
  );
}

/** 홈 위쪽의 바로 가기 한 칸. 아이콘과 이름을 세로로 놓는다. */
function QuickLink({
  to,
  label,
  children,
}: {
  to: '/create' | '/verify' | '/admin';
  label: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="bg-surface text-ink-soft flex min-h-[68px] min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-2.5 text-[13px] leading-[18px] font-semibold no-underline"
    >
      <svg
        aria-hidden
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
      {label}
    </Link>
  );
}

const ballotLabel = (e: ElectionSummary) => (isOpenBallot(e) ? '기명투표' : '비밀투표');

function RestRow({ election: e }: { election: ElectionSummary }) {
  const phase = phaseOf(e.status);
  return (
    <Link
      to={phase === 'published' || phase === 'ended' ? '/elections/$id/result' : '/elections/$id'}
      params={{ id: e.id }}
      className="border-line text-ink flex items-center justify-between gap-3 border-b py-4 no-underline last:border-b-0"
    >
      <div className="flex min-w-0 flex-col gap-[5px]">
        <OrgName org={e.org} />
        <span className="text-base leading-[22px] font-semibold">{e.title}</span>
        <span className="text-ink-2 text-[13px] leading-[18px]">
          {phase === 'upcoming'
            ? `${formatDateTime(e.opensAt)} 시작`
            : phase === 'published'
              ? `${formatDateTime(e.closesAt)} 종료, 결과 공표`
              : phase === 'ended'
                ? `${formatDateTime(e.closesAt)} 종료, ${statusBadge(e.status).label}`
                : `${formatDateTime(e.closesAt)} 종료, 개표 전`}
        </span>
      </div>
      {phase === 'published' ? (
        <span className="text-accent shrink-0 text-sm font-semibold">결과 보기</span>
      ) : phase === 'ended' ? (
        <span className="text-accent shrink-0 text-sm font-semibold">공고 보기</span>
      ) : (
        <Pill>{phase === 'upcoming' ? '예정' : '마감'}</Pill>
      )}
    </Link>
  );
}

export namespace HomePage {
  export type Props = { userName: string; canManage: boolean; onLogout: () => void };
}
