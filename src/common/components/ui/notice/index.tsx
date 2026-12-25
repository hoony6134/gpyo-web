import { type ReactNode } from 'react';

import { cn } from '@/common/utils';

import { AlertBadge, CheckBadge } from '../icons';

const tones = {
  positive: 'bg-positive-soft text-positive-ink',
  warning: 'bg-warning-soft text-warning-ink',
  negative: 'bg-negative-soft text-negative',
  neutral: 'bg-bg text-ink',
  accent: 'bg-accent-soft text-accent-strong',
} as const;

/** 결과나 주의를 알리는 색 상자. */
export function Notice({ tone = 'neutral', icon = true, className, children }: Notice.Props) {
  return (
    <div
      role={tone === 'negative' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-[14px] p-4 text-[15px] leading-[22px] font-semibold',
        tones[tone],
        className,
      )}
    >
      {icon && tone === 'positive' && <CheckBadge className="mt-0.5" />}
      {icon && tone === 'negative' && <AlertBadge className="mt-0.5" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export namespace Notice {
  export type Props = {
    tone?: keyof typeof tones;
    icon?: boolean;
    className?: string;
    children: ReactNode;
  };
}
