import { useEffect } from 'react';

import { Link, Navigate } from '@tanstack/react-router';

import {
  BottomCta,
  InfoRow,
  Notice,
  PageLead,
  PageTitle,
  VoterShell,
  buttonClass,
  toast,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime, formatReceipt, saveReceiptImage } from '@/common/utils';
import {
  ballotStatusView,
  isOpenBallot,
  useElection,
  useLocalVote,
  useMyBallotCheck,
  useMyOpenBallot,
} from '@/features/election/viewmodels';

import { QueryState } from '../components';

const smallButton = 'text-ink h-11 flex-1 rounded-xl border-0 bg-white text-[15px] font-semibold';

export function DonePage({ id }: DonePage.Props) {
  const query = useElection(id);
  const detail = query.data;
  const { receipt } = useLocalVote(id);
  const openBallot = isOpenBallot(detail);
  const mine = useMyOpenBallot(id, openBallot);
  const lookup = useMyBallotCheck(detail);
  const { mutate, isIdle } = lookup;
  const state = lookup.data ? ballotStatusView(lookup.data) : null;

  // 투표함의 대답을 믿지 않고, 게시판을 내려받아 검증한 뒤 내 표를 직접 찾는다
  useEffect(() => {
    if (detail && !openBallot && receipt && isIdle) mutate(receipt);
  }, [detail, openBallot, receipt, isIdle, mutate]);

  if (!detail) return <QueryState loading={query.isPending} error={query.error} />;
  if (openBallot) {
    if (mine.isPending) return <QueryState loading />;
    const choices = mine.data?.choices;
    if (!choices) return <Navigate to="/elections/$id" params={{ id }} replace />;
    return (
      <VoterShell as="main" className="pt-[max(env(safe-area-inset-top),88px)]">
        <img src="/img/clay_check.svg" alt="" width={88} height={88} className="-ml-1 block" />
        <PageTitle className="mt-6">투표가 완료됐어요</PageTitle>
        <PageLead>결과는 {formatDateTime(detail.closesAt)} 이후 공개돼요.</PageLead>
        <div className="bg-bg mt-8 flex flex-col gap-3.5 rounded-[20px] p-5">
          <span className="text-ink-2 text-sm font-semibold">내가 낸 표</span>
          {choices.map((c, k) => (
            <span key={k} className="text-[17px] leading-[26px] font-semibold">
              {detail.election.contests[k]?.options[c] ?? ''}
            </span>
          ))}
          <span className="text-ink-2 text-[13px] leading-[18px]">
            기명투표라 검증 코드가 없어요. 내 표는 이름과 함께 기록됐고, 개표가 끝난 뒤 선거
            관리자만 볼 수 있어요.
          </span>
        </div>
        <div className="mt-5 flex flex-col gap-4">
          <InfoRow label="선거">{detail.election.title}</InfoRow>
          <InfoRow label="제출한 시각">
            {mine.data?.castAt ? formatDateTime(mine.data.castAt) : '—'}
          </InfoRow>
        </div>
        <BottomCta>
          <Link to="/" className={buttonClass({ block: true })}>
            홈으로
          </Link>
        </BottomCta>
      </VoterShell>
    );
  }
  if (!receipt) return <Navigate to="/elections/$id" params={{ id }} replace />;

  const code = formatReceipt(receipt.receipt);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(receipt.receipt);
      toast('검증 코드를 복사했어요');
    } catch {
      toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요.');
    }
  };
  const saveImage = () =>
    saveReceiptImage(detail.election.title ?? '선거관리시스템', receipt.receipt).catch((e) =>
      toast(errorMessage(e)),
    );

  return (
    <VoterShell as="main" className="pt-[max(env(safe-area-inset-top),88px)]">
      <img src="/img/clay_check.svg" alt="" width={88} height={88} className="-ml-1 block" />
      <PageTitle className="mt-6">투표가 완료됐어요</PageTitle>
      <PageLead>결과는 {formatDateTime(detail.closesAt)} 이후 공개돼요.</PageLead>

      <div className="bg-bg mt-8 flex flex-col gap-3.5 rounded-[20px] p-5">
        <span className="text-ink-2 text-sm font-semibold">검증 코드</span>
        <span className="text-[17px] leading-[26px] font-semibold tracking-[0.5px] select-all">
          {code}
        </span>
        <span className="text-ink-2 text-[13px] leading-[18px]">
          제출하기 전에 확인 화면에서 본 코드와 같아야 해요. 개표 후 내 표가 포함됐는지 확인할 때
          써요.
        </span>
        <div className="mt-1 flex gap-2">
          <button type="button" onClick={copy} className={smallButton}>
            코드 복사
          </button>
          <button type="button" onClick={saveImage} className={smallButton}>
            이미지로 저장
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-4">
        <InfoRow label="선거">{detail.election.title}</InfoRow>
        <InfoRow label="제출 확인">
          {state ? (
            <span
              className={
                state.tone === 'positive'
                  ? 'text-positive'
                  : state.tone === 'warning'
                    ? 'text-warning'
                    : 'text-negative'
              }
            >
              {state.label}
            </span>
          ) : lookup.isPending || lookup.isIdle ? (
            <span className="text-ink-2">게시판을 검증하는 중</span>
          ) : (
            <span className="text-warning">확인하지 못했어요</span>
          )}
        </InfoRow>
        {state && state.tone !== 'positive' && <Notice tone={state.tone}>{state.text}</Notice>}
        {lookup.isError && <Notice tone="warning">{errorMessage(lookup.error)}</Notice>}
      </div>

      <BottomCta>
        <Link to="/" className={buttonClass({ block: true })}>
          홈으로
        </Link>
        {detail.turnoutVisibility !== 'NONE' && (
          <Link
            to="/elections/$id/turnout"
            params={{ id }}
            className="text-accent flex h-11 items-center justify-center text-[15px] font-semibold no-underline"
          >
            투표율 보기
          </Link>
        )}
      </BottomCta>
    </VoterShell>
  );
}

export namespace DonePage {
  export type Props = { id: string };
}
