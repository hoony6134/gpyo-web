import { type FormEvent, useState } from 'react';

import { Link } from '@tanstack/react-router';

import {
  BackLink,
  BottomCta,
  Button,
  CenterState,
  Notice,
  PageTitle,
  VoterShell,
  buttonClass,
} from '@/common/components';
import { env, errorMessage } from '@/common/lib';
import { cn, formatReceipt, normalizeReceipt } from '@/common/utils';
import {
  type ElectionSummary,
  ballotStatusView,
  boardRecordNote,
  localReceiptOf,
  isOpenBallot,
  phaseOf,
  useBoardDownload,
  useElection,
  useElections,
  useMyBallotCheck,
  visibilityOf,
} from '@/features/election/viewmodels';

import { BoardCheckPanel } from '../components';

export function VerifyPage({ electionId }: VerifyPage.Props) {
  const list = useElections();
  // 기명투표는 투표함도 게시판도 쓰지 않아서 확인할 검증 코드가 없다
  const candidates = (list.data ?? []).filter(
    (e) => phaseOf(e.status) !== 'upcoming' && !isOpenBallot(e),
  );
  // 선거를 고르지 않았으면 이 기기에 검증 코드가 있는 선거부터 보여 준다
  const picked =
    candidates.find((e) => e.id === electionId) ??
    candidates.find((e) => localReceiptOf(e.id)) ??
    candidates[0];

  return (
    <VoterShell as="main">
      <BackLink to="/" />
      {picked ? (
        <VerifyElection key={picked.id} election={picked} candidates={candidates} />
      ) : list.isPending ? (
        <CenterState loading />
      ) : (
        <>
          <PageTitle className="mt-2">내 표 확인</PageTitle>
          <CenterState
            title="확인할 선거가 없어요"
            description={list.isError ? errorMessage(list.error) : undefined}
          />
        </>
      )}
    </VoterShell>
  );
}

function VerifyElection({
  election: summary,
  candidates,
}: {
  election: ElectionSummary;
  candidates: ElectionSummary[];
}) {
  const id = summary.id;
  const detail = useElection(id).data;
  const stored = localReceiptOf(id);
  const [code, setCode] = useState(stored ? formatReceipt(stored.receipt) : '');
  const lookup = useMyBallotCheck(detail);
  const state = lookup.data ? ballotStatusView(lookup.data) : null;
  const download = useBoardDownload(id, detail?.boxUrl);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const receipt = normalizeReceipt(code);
    // 이 기기에 남아 있는 내 검증 코드라면 제출할 때 받아 둔 revision 과 체인 값도 함께 견준다
    lookup.mutate(stored?.receipt === receipt ? stored : { receipt });
  };

  return (
    <>
      <PageTitle className="mt-2">
        {lookup.data?.status === 'COUNTED' && state?.tone === 'positive' ? (
          <>
            내 표가 게시판에
            <br />
            들어 있어요
          </>
        ) : lookup.data?.status === 'MISSING' ? (
          <>
            이 코드의 표를
            <br />
            찾지 못했어요
          </>
        ) : lookup.data ? (
          <>
            내 표를 다시
            <br />
            확인해 주세요
          </>
        ) : (
          <>
            내 표가 들어갔는지
            <br />
            확인해요
          </>
        )}
      </PageTitle>

      {candidates.length > 1 && (
        <div className="mt-5 flex flex-wrap gap-2">
          {candidates.map((e) => (
            <Link
              key={e.id}
              to="/verify"
              search={{ election: e.id }}
              replace
              aria-current={e.id === id ? 'true' : undefined}
              className={cn(
                'flex h-11 items-center rounded-full border-2 px-3.5 text-sm font-semibold no-underline',
                e.id === id
                  ? 'border-accent bg-accent-tint text-accent-strong'
                  : 'border-line-strong text-ink-soft bg-white',
              )}
            >
              {e.title}
            </Link>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="mt-6 flex flex-col">
        <label htmlFor="receipt" className="text-ink-2 text-sm font-semibold">
          검증 코드
        </label>
        <textarea
          id="receipt"
          rows={3}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            lookup.reset();
          }}
          spellCheck={false}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="투표를 마쳤을 때 받은 코드"
          className="bg-bg text-ink mt-2 box-border w-full resize-none rounded-[14px] border-0 px-4 py-3.5 text-[17px] leading-[26px] font-semibold"
        />
        {state && (
          <Notice tone={state.tone} className="mt-3">
            {summary.title}: {state.text}
          </Notice>
        )}
        {lookup.isError && (
          <Notice tone="negative" className="mt-3">
            {errorMessage(lookup.error)}
          </Notice>
        )}
        <Button
          type="submit"
          size="md"
          className="mt-3"
          disabled={lookup.isPending || !detail || normalizeReceipt(code).length === 0}
        >
          {lookup.isPending ? '게시판을 검증하는 중' : '확인하기'}
        </Button>
      </form>

      <h2 className="m-0 mt-7 mb-1 text-[17px] font-bold">이 선거의 공개 검증</h2>
      <div className="mt-3">
        {detail ? (
          <BoardCheckPanel
            election={detail.election}
            boxUrl={detail.boxUrl}
            note={boardRecordNote(visibilityOf(detail))}
          />
        ) : (
          <CenterState loading />
        )}
      </div>

      <BottomCta>
        {download.isError && <Notice tone="negative">{errorMessage(download.error)}</Notice>}
        <div className="flex gap-2.5">
          <a
            href={env.verifierUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: 'secondary', className: 'flex-1 px-3 text-[15px]' })}
          >
            독립 검증 도구
          </a>
          <Button
            variant="secondary"
            className="flex-1 px-3 text-[15px]"
            disabled={download.isPending || !detail}
            onClick={() => download.mutate()}
          >
            게시판 기록 받기
          </Button>
        </div>
        <p className="text-ink-2 m-0 text-center text-[13px] leading-[18px]">
          소스 코드는 AGPL-3.0으로 공개되어 있어요.
        </p>
      </BottomCta>
    </>
  );
}

export namespace VerifyPage {
  export type Props = { electionId?: string };
}
