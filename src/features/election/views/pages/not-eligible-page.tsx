import { useState } from 'react';

import {
  BackLink,
  BottomCta,
  Button,
  InfoRow,
  PageLead,
  PageTitle,
  TextArea,
  VoterShell,
} from '@/common/components';
import { cn, maskStudentId } from '@/common/utils';
import { useElection } from '@/features/election/viewmodels';

const reasons = ['최근에 입사했어요', '하우스가 달라요', '복학했어요', '기타'] as const;

export function NotEligiblePage({ id, studentId }: NotEligiblePage.Props) {
  const detail = useElection(id).data;
  const [reason, setReason] = useState<(typeof reasons)[number]>(reasons[0]);
  const [memo, setMemo] = useState('');

  return (
    <VoterShell as="main">
      <BackLink to="/" />
      <img src="/img/clay_search.svg" alt="" width={72} height={72} className="mt-1 -ml-1 block" />
      <PageTitle className="mt-2">
        선거인 명부에서
        <br />
        찾을 수 없어요
      </PageTitle>
      <PageLead>명부가 잘못됐다면 이의신청을 보내 주세요.</PageLead>

      <div className="bg-bg mt-5 flex flex-col gap-3.5 rounded-[18px] px-5 py-4">
        <InfoRow label="선거">{detail?.election.title ?? '—'}</InfoRow>
        <InfoRow label="확인한 학번">{maskStudentId(studentId)}</InfoRow>
      </div>

      <span id="why-label" className="mt-5 text-[15px] font-semibold">
        어떤 상황인가요?
      </span>
      <div role="group" aria-labelledby="why-label" className="mt-2.5 flex flex-wrap gap-2">
        {reasons.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={r === reason}
            onClick={() => setReason(r)}
            className={cn(
              'h-11 rounded-full border-2 px-3.5 text-sm font-semibold',
              r === reason
                ? 'border-accent bg-accent-tint text-accent-strong'
                : 'border-line-strong text-ink-soft bg-white',
            )}
          >
            {r}
          </button>
        ))}
      </div>
      <TextArea
        rows={2}
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        placeholder="자세한 내용 (선택)"
        aria-label="자세한 내용"
        className="mt-3"
      />

      <BottomCta>
        <p className="text-ink-2 m-0 text-center text-[13px] leading-[18px]">
          이의신청 접수는 준비 중이에요. 지금은 선거관리위원회에 직접 알려 주세요.
        </p>
        <Button block disabled>
          이의신청 보내기
        </Button>
      </BottomCta>
    </VoterShell>
  );
}

export namespace NotEligiblePage {
  export type Props = { id: string; studentId?: string | null };
}
