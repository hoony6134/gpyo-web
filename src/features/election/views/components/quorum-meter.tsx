import { ProgressBar } from '@/common/components';
import { cn, formatPct } from '@/common/utils';
import { type Turnout, votersToQuorum } from '@/features/election/viewmodels';

import { MilestoneList } from './milestone-list';

/** 투표율 막대와 그 아래 한 줄: "투표율 41% · 개표 기준 33% 충족". 마일스톤이 있으면 막대에 눈금을 내고 아래에 글로 적는다. */
export function QuorumMeter({ turnout, size = 'sm', variant = 'compact' }: QuorumMeter.Props) {
  const { pct, quorumPct, quorumMet } = turnout;
  const left = votersToQuorum(turnout);
  const milestones = turnout.milestones ?? [];
  // 갱신 주기가 "마감 후에만"이면 마감 전에는 비율이 없다
  if (pct === null)
    return (
      <div className="flex flex-col gap-3">
        <span className="text-ink-2 text-[13px] leading-[18px]">투표율은 마감 뒤에 공개돼요.</span>
        <MilestoneList milestones={milestones} />
      </div>
    );
  const status =
    quorumPct === null ? null : quorumMet ? '충족' : left !== null ? `${left}명 남음` : '미달';
  return (
    <div className="flex flex-col gap-3">
      <ProgressBar
        value={pct}
        threshold={quorumPct ?? undefined}
        marks={milestones.map((m) => m.percent)}
        size={size}
        label="투표율"
      />
      <div className="flex justify-between gap-3 text-[13px] leading-[18px]">
        {variant === 'compact' ? (
          <span className="font-semibold">투표율 {formatPct(pct)}</span>
        ) : (
          <span className="text-ink-2">
            {quorumPct === null ? '개표 기준 없음' : `개표 기준 ${formatPct(quorumPct)}`}
            {quorumPct !== null && turnout.electorate !== undefined
              ? ` (${Math.ceil((turnout.electorate * quorumPct) / 100)}명)`
              : ''}
          </span>
        )}
        {status && (
          <span className={cn('font-semibold', quorumMet ? 'text-positive' : 'text-warning')}>
            {variant === 'compact' ? `개표 기준 ${formatPct(quorumPct!)} ${status}` : status}
          </span>
        )}
      </div>
      <MilestoneList milestones={milestones} />
    </div>
  );
}

export namespace QuorumMeter {
  export type Props = { turnout: Turnout; size?: 'sm' | 'md'; variant?: 'compact' | 'detail' };
}
