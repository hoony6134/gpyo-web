import { type ReactNode } from 'react';

import { cn } from '@/common/utils';

/** "이름 — 값" 한 줄. */
export function InfoRow({ label, children, className }: InfoRow.Props) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 text-[15px] leading-[22px]',
        className,
      )}
    >
      <span className="text-ink-2 shrink-0">{label}</span>
      <span className="min-w-0 text-right font-semibold">{children}</span>
    </div>
  );
}

export namespace InfoRow {
  export type Props = { label: ReactNode; children: ReactNode; className?: string };
}
