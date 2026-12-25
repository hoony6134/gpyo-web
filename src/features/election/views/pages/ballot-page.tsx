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
  type Choice,
  type ElectionDetail,
  type RankedPick,
  allowsBlank,
  isRankedContest,
  materialsOf,
  phaseOf,
  pickComplete,
  pickToRanking,
  prepareDraft,
  rankingToPick,
  useBallotDraft,
  useElection,
  useLocalVote,
} from '@/features/election/viewmodels';

import { OptionCard, QueryState, RankedField } from '../components';

export function BallotPage({ id }: BallotPage.Props) {
  const query = useElection(id);
  const local = useLocalVote(id);
  const detail = query.data;

  if (!detail) return <QueryState loading={query.isPending} error={query.error} />;
  // 투표권이 없거나 투표 중이 아니면 선거 안내로 돌려보낸다
  if (!local.token || phaseOf(detail.status) !== 'open')
    return <Navigate to="/elections/$id" params={{ id }} replace />;
  return <BallotForm detail={detail} />;
}

function BallotForm({ detail }: { detail: ElectionDetail }) {
  const { election } = detail;
  const id = election.id;
  const navigate = useNavigate();
  const draft = useBallotDraft(id);
  // 문항마다 고르는 중인 값. 순위 선택 문항은 1순위와 2순위를 따로 들고 있다.
  const [choices, setChoices] = useState<(number | null)[]>(() =>
    election.contests.map((_, k) => {
      const saved = draft.choices[k];
      return typeof saved === 'number' ? saved : null;
    }),
  );
  const [picks, setPicks] = useState<RankedPick[]>(() =>
    election.contests.map((contest, k) => rankingToPick(draft.choices[k], allowsBlank(contest))),
  );
  const [error, setError] = useState<string | null>(null);
  const single = election.contests.length === 1;
  const ranked = election.contests.map(isRankedContest);
  const complete = election.contests.every((_, k) =>
    ranked[k] ? pickComplete(picks[k]) : choices[k] !== null,
  );

  const next = (e: FormEvent) => {
    e.preventDefault();
    if (!complete) return;
    try {
      prepareDraft(
        detail,
        election.contests.map((_, k): Choice =>
          ranked[k] ? pickToRanking(picks[k])! : choices[k]!,
        ),
      );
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
            ? election.contests[0].title ||
              (ranked[0] ? '1순위와 2순위를 골라 주세요' : '누구를 선택하시겠어요?')
            : '문항마다 골라 주세요'}
        </PageTitle>
        <PageLead>
          {single
            ? ranked[0]
              ? '뽑고 싶은 순서대로 두 명까지 고를 수 있어요. 2순위는 비워 둘 수 있어요.'
              : '하나만 고를 수 있어요.'
            : ranked.some(Boolean)
              ? '순위를 정하는 문항은 두 명까지, 나머지 문항은 하나만 고를 수 있어요.'
              : '문항마다 하나만 고를 수 있어요.'}
        </PageLead>
        {election.contests.map((contest, k) =>
          ranked[k] ? (
            <section
              key={k}
              aria-label={contest.title || `문항 ${k + 1}`}
              className={cn('flex flex-col gap-4', k === 0 ? 'mt-7' : 'mt-9')}
            >
              {!single && (
                <span className="text-[17px] leading-6 font-bold">
                  {contest.title || `문항 ${k + 1}`}
                </span>
              )}
              <RankedField
                name={`contest-${k}`}
                options={contest.options}
                allowBlank={allowsBlank(contest)}
                pick={picks[k]}
                onChange={(pick) => setPicks((prev) => prev.map((v, i) => (i === k ? pick : v)))}
                materialsOf={(o) => materialsOf(detail, k, o)}
              />
            </section>
          ) : (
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
          ),
        )}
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

export namespace BallotPage {
  export type Props = { id: string };
}
