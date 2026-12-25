import { type ReactNode } from 'react';

import { Link, type LinkProps } from '@tanstack/react-router';

import { cn } from '@/common/utils';

import { ChevronLeft, PageSkeleton, Spinner } from '../../ui';
import { PageMotion } from '../page-motion';

/**
 * 투표자 화면의 틀. 폭은 480 까지만 넓어지고 가운데에 놓인다. 넓은 화면에서는 바깥을 한 단계 어둡게 깔고 본문을 둥근 판으로 띄운다(그림자 없음). 판은 화면에 고정되고 안쪽만 스크롤된다.
 * `tone="plain"` 은 흰 바탕(선택·확인 화면), `tone="grouped"` 는 회색 바탕에 카드를 올리는 화면.
 */
export function VoterShell({
  tone = 'plain',
  as: Tag = 'div',
  className,
  children,
}: VoterShell.Props) {
  return (
    <div
      className={cn(
        // 넓은 화면에서는 둥근 판을 화면에 고정하고 그 안쪽만 스크롤한다
        'min-[520px]:bg-backdrop min-h-dvh min-[520px]:h-dvh min-[520px]:overflow-hidden min-[520px]:py-6',
        tone === 'plain' ? 'bg-surface' : 'bg-bg',
      )}
    >
      <Tag
        className={cn(
          'text-ink mx-auto box-border flex min-h-dvh w-full max-w-[480px] flex-col',
          'pt-[max(env(safe-area-inset-top),56px)] pb-[max(env(safe-area-inset-bottom),34px)]',
          'min-[520px]:h-[calc(100dvh-48px)] min-[520px]:min-h-0 min-[520px]:[scrollbar-width:thin] min-[520px]:overflow-y-auto min-[520px]:overscroll-contain min-[520px]:rounded-[32px]',
          tone === 'plain' ? 'bg-surface px-6' : 'bg-bg px-5',
          className,
        )}
      >
        <PageMotion>{children}</PageMotion>
      </Tag>
    </div>
  );
}

export namespace VoterShell {
  export type Props = {
    tone?: 'plain' | 'grouped';
    as?: 'div' | 'main';
    className?: string;
    children: ReactNode;
  };
}

export function BackLink(props: LinkProps) {
  return (
    <Link
      aria-label="뒤로"
      className="text-ink -mt-2.5 -ml-3 flex size-11 items-center justify-center"
      {...props}
    >
      <ChevronLeft />
    </Link>
  );
}

export function PageTitle({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <h1 className={cn('m-0 text-[26px] leading-[35px] font-bold tracking-[-0.5px]', className)}>
      {children}
    </h1>
  );
}

export function PageLead({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <p className={cn('text-ink-2 m-0 mt-2 text-[15px] leading-[22px]', className)}>{children}</p>
  );
}

/** 불러오는 중·오류·빈 상태를 화면 가운데에 보여 준다. */
export function CenterState({ title, description, action, loading }: CenterState.Props) {
  // 설명 없이 불러오는 중이면 화면 뼈대를 보여 준다. 설명이 있으면(로그인 처리 등) 돌림 표시를 쓴다.
  if (loading && !title && !description && !action) return <PageSkeleton />;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
      {loading && <Spinner />}
      {title && <p className="m-0 text-[17px] leading-6 font-bold">{title}</p>}
      {description && <p className="text-ink-2 m-0 text-[15px] leading-[22px]">{description}</p>}
      {action}
    </div>
  );
}

export namespace CenterState {
  export type Props = {
    title?: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    loading?: boolean;
  };
}
