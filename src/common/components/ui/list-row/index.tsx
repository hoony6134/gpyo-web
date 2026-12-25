import { type ReactNode } from 'react';

import { cn } from '@/common/utils';

/** 카드 안에서 줄을 나눠 쌓는 목록의 한 줄. 마지막 줄은 밑줄이 없다. */
export function ListRow({ title, description, leading, trailing, className }: ListRow.Props) {
  return (
    <div
      className={cn(
        'border-line flex items-center gap-3.5 border-b py-3.5 last:border-b-0',
        className,
      )}
    >
      {leading}
      <div className="flex min-w-0 flex-1 flex-col gap-[5px]">
        <span className="text-base leading-[22px] font-semibold">{title}</span>
        {description && (
          <span className="text-ink-2 text-[13px] leading-[18px]">{description}</span>
        )}
      </div>
      {trailing}
    </div>
  );
}

export namespace ListRow {
  export type Props = {
    title: ReactNode;
    description?: ReactNode;
    leading?: ReactNode;
    trailing?: ReactNode;
    className?: string;
  };
}
