import { cn } from '@/common/utils';

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/**
 * 진행 막대. `threshold`(개표 기준 %)를 주면 기준 구간을 짙게 칠하고 그 끝에 눈금을 낸다.
 * 기준에 못 미친 막대는 경고색으로 그린다. `marks`(마일스톤 %)는 가는 눈금으로만 낸다: 색을 바꾸지 않는다.
 */
export function ProgressBar({
  value,
  threshold,
  marks,
  tone,
  size = 'sm',
  label,
  className,
}: ProgressBar.Props) {
  const pct = clamp(value);
  const th = threshold === undefined ? undefined : clamp(threshold);
  const fill = tone ?? (th !== undefined && pct < th ? 'warning' : 'accent');
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn(
        'bg-line-strong relative overflow-hidden rounded-full',
        size === 'sm' ? 'h-2' : 'h-2.5',
        className,
      )}
      style={
        th === undefined
          ? undefined
          : {
              background: `linear-gradient(90deg, var(--color-track-quorum) ${th}%, var(--color-track) ${th}%)`,
            }
      }
    >
      <div
        className={cn(
          'h-full rounded-full',
          fill === 'accent' && 'bg-accent',
          fill === 'warning' && 'bg-warning-bar',
          fill === 'muted' && 'bg-ink-3',
        )}
        style={{ width: `${pct}%` }}
      />
      {marks?.map((m) => (
        <div
          key={m}
          aria-hidden="true"
          data-mark="milestone"
          className="bg-ink-3 absolute inset-y-0 -ml-px w-0.5 opacity-70"
          style={{ left: `${clamp(m)}%` }}
        />
      ))}
      {th !== undefined && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 -ml-[1.5px] w-[3px] bg-white"
          style={{ left: `${th}%` }}
        />
      )}
    </div>
  );
}

export namespace ProgressBar {
  export type Props = {
    /** 0–100 */
    value: number;
    /** 0–100. 개표 기준 위치 */
    threshold?: number;
    /** 0–100. 마일스톤 위치. 보여 주기만 하는 눈금이다 */
    marks?: number[];
    tone?: 'accent' | 'warning' | 'muted';
    size?: 'sm' | 'md';
    label: string;
    className?: string;
  };
}
