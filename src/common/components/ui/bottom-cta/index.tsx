import { type ReactNode } from 'react';

import { cn } from '@/common/utils';

/** 화면 맨 아래에 붙는 행동 영역. 내용이 짧으면 바닥으로 밀리고, 길면 내용 뒤에 온다. */
export function BottomCta({ direction = 'column', className, children }: BottomCta.Props) {
  return (
    <div
      className={cn(
        'mt-auto flex pt-8',
        direction === 'column' ? 'flex-col gap-3.5' : 'flex-row gap-2.5',
        className,
      )}
    >
      {children}
    </div>
  );
}

export namespace BottomCta {
  export type Props = { direction?: 'column' | 'row'; className?: string; children: ReactNode };
}
