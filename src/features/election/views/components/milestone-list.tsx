import { cn } from '@/common/utils';
import { type TurnoutMilestone, milestoneText } from '@/features/election/viewmodels';

/**
 * 투표율 마일스톤의 지금 상태를 한 줄씩 보여 준다. 막대의 눈금은 눈으로만 보이므로, 같은 내용을 여기서 글로 읽을 수 있다.
 * 마일스톤은 보여 주기만 하는 표시다. 개표를 막는 "개표 기준"과는 다른 줄에 다른 말로 적는다.
 */
export function MilestoneList({ milestones, className }: MilestoneList.Props) {
  if (milestones.length === 0) return null;
  return (
    <ul
      aria-label="투표율 마일스톤"
      className={cn('m-0 flex list-none flex-col gap-1.5 p-0', className)}
    >
      {milestones.map((m) => (
        <li key={m.percent} className="flex items-start gap-2 text-[13px] leading-[18px]">
          <span
            aria-hidden="true"
            className={cn(
              'mt-[5px] size-2 shrink-0 rounded-full',
              m.reached ? 'bg-positive' : 'border-ink-3 border bg-transparent',
            )}
          />
          <span className={cn('min-w-0 break-words', m.reached ? 'font-semibold' : 'text-ink-2')}>
            {milestoneText(m)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export namespace MilestoneList {
  export type Props = { milestones: TurnoutMilestone[]; className?: string };
}
