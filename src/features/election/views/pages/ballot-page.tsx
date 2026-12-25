import { type FormEvent, useState } from 'react';

import { Navigate, useNavigate } from '@tanstack/react-router';

import {
  BackLink,
  BottomCta,
  Button,
  Notice,
  PageLead,
  PageTitle,
  VoterShell,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { cn } from '@/common/utils';
import {
  type ElectionDetail,
  hasRankedContest,
  materialsOf,
  phaseOf,
  prepareDraft,
  useBallotDraft,
  useElection,
  useLocalVote,
} from '@/features/election/viewmodels';

import { OptionCard, QueryState } from '../components';

export function BallotPage({ id }: BallotPage.Props) {
  const query = useElection(id);
  const local = useLocalVote(id);
  const detail = query.data;

  if (!detail) return <QueryState loading={query.isPending} error={query.error} />;
  // 투표권이 없거나 투표 중이 아니면 선거 안내로 돌려보낸다
  if (!local.token || phaseOf(detail.status) !== 'open')
    return <Navigate to="/elections/$id" params={{ id }} replace />;
  if (hasRankedContest(detail)) return <RankedPreview detail={detail} />;
  return <BallotForm detail={detail} />;
}

function BallotForm({ detail }: { detail: ElectionDetail }) {
  const { election } = detail;
  const id = election.id;
  const navigate = useNavigate();
  const draft = useBallotDraft(id);
  const [choices, setChoices] = useState<(number | null)[]>(() =>
    election.contests.map((_, k) => draft.choices[k] ?? null),
  );
  const [error, setError] = useState<string | null>(null);
  const single = election.contests.length === 1;
  const complete = choices.every((c) => c !== null);

  const next = (e: FormEvent) => {
    e.preventDefault();
    if (!complete) return;
    try {
      prepareDraft(detail, choices as number[]);
      void navigate({ to: '/elections/$id/confirm', params: { id } });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <VoterShell>
      <form onSubmit={next} className="flex flex-1 flex-col">
        <BackLink to="/elections/$id" params={{ id }} />
        <span className="text-ink-2 mt-1 text-[13px] leading-[18px] font-semibold">
          {election.title}
        </span>
        <PageTitle className="mt-1.5">
          {single
            ? election.contests[0].title || '누구를 선택하시겠어요?'
            : '문항마다 하나씩 골라 주세요'}
        </PageTitle>
        <PageLead>{single ? '하나만 고를 수 있어요.' : '문항마다 하나만 고를 수 있어요.'}</PageLead>
        {election.contests.map((contest, k) => (
          <div
            key={k}
            role="radiogroup"
            aria-label={contest.title || '선택지'}
            className={cn('flex flex-col gap-4', k === 0 ? 'mt-7' : 'mt-9')}
          >
            {!single && (
              <span className="text-[17px] leading-6 font-bold">
                {contest.title || `문항 ${k + 1}`}
              </span>
            )}
            {contest.options.map((option, o) => (
              <OptionCard
                key={o}
                name={`contest-${k}`}
                value={o}
                number={o + 1}
                label={option}
                checked={choices[k] === o}
                materials={materialsOf(detail, k, o)}
                onChange={() => setChoices((prev) => prev.map((v, i) => (i === k ? o : v)))}
              />
            ))}
          </div>
        ))}
        <BottomCta>
          {error && <Notice tone="negative">{error}</Notice>}
          <Button type="submit" block disabled={!complete}>
            다음
          </Button>
        </BottomCta>
      </form>
    </VoterShell>
  );
}

/** 순위 투표 화면. 집계 방식이 정해질 때까지 고를 수 없게 막아 둔다. */
function RankedPreview({ detail }: { detail: ElectionDetail }) {
  const { election } = detail;
  return (
    <VoterShell>
      <BackLink to="/elections/$id" params={{ id: election.id }} />
      <span className="text-ink-2 mt-1 text-[13px] leading-[18px] font-semibold">
        {election.title}
      </span>
      <PageTitle className="mt-1.5">
        1순위와 2순위를
        <br />
        정해 주세요
      </PageTitle>
      <Notice tone="warning" className="mt-5">
        순위 투표는 준비 중이에요.
      </Notice>
      <div aria-disabled="true" className="mt-6 flex flex-col gap-4 opacity-55">
        {(election.contests[0]?.options ?? []).map((option, o) => (
          <div
            key={o}
            className="border-line-strong flex items-center gap-3 rounded-[18px] border-2 p-4"
          >
            <span className="min-w-0 flex-1 text-[17px] font-bold">{option}</span>
            <button
              type="button"
              disabled
              aria-pressed="false"
              className="bg-chip text-ink-soft h-11 rounded-xl border-0 px-3.5 text-[15px] font-semibold"
            >
              선택
            </button>
          </div>
        ))}
      </div>
      <BottomCta>
        <Button block disabled>
          다음
        </Button>
      </BottomCta>
    </VoterShell>
  );
}

export namespace BallotPage {
  export type Props = { id: string };
}
