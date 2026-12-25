import { type HTMLAttributes } from 'react';

import { cn } from '@/common/utils';

/** 흰 바탕 카드. 투표자 화면은 radius 20 · padding 20, 관리자 화면은 radius 16 · padding 24. */
export function Card({ tone = 'voter', as: Tag = 'div', className, ...props }: Card.Props) {
  return (
    <Tag
      className={cn(
        'bg-surface shadow-card box-border min-w-0',
        tone === 'voter' ? 'rounded-[20px] p-5' : 'rounded-2xl p-6 max-[760px]:px-[18px]',
        className,
      )}
      {...props}
    />
  );
}

export namespace Card {
  export type Props = HTMLAttributes<HTMLElement> & {
    tone?: 'voter' | 'admin';
    as?: 'div' | 'section' | 'aside';
  };
}
