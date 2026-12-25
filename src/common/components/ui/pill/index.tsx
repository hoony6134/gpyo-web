import { type ReactNode } from 'react';

import { cn } from '@/common/utils';

const tones = {
  accent: 'bg-accent-soft text-accent-strong',
  positive: 'bg-positive-soft text-positive',
  warning: 'bg-warning-soft text-warning',
  negative: 'bg-negative-soft text-negative',
  neutral: 'bg-chip text-ink-muted',
} as const;

export function Pill({ tone = 'neutral', className, children }: Pill.Props) {
  return (
    <span
      className={cn(
        'inline-flex h-[26px] shrink-0 items-center rounded-full px-2.5 text-[13px] font-semibold whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export namespace Pill {
  export type Tone = keyof typeof tones;
  export type Props = { tone?: Tone; className?: string; children: ReactNode };
}
