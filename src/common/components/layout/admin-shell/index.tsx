import { type ReactNode } from 'react';

import { Link, type LinkProps } from '@tanstack/react-router';

import { cn } from '@/common/utils';

import { LogoMark } from '../../ui';
import { PageMotion } from '../page-motion';

const linkBase =
  'flex h-11 shrink-0 items-center rounded-[10px] px-3 text-[15px] whitespace-nowrap max-[760px]:h-10';

/**
 * 관리자 화면의 틀. 넓은 화면에서는 왼쪽에 세로 메뉴가 있고,
 * 760px 이하에서는 위에 붙는 가로 탭 줄이 된다.
 */
export function AdminShell({ items, footer, children }: AdminShell.Props) {
  return (
    <div className="bg-bg text-ink flex min-h-dvh flex-col min-[761px]:flex-row">
      <nav
        aria-label="관리 메뉴"
        className={cn(
          'bg-surface box-border flex gap-[7px]',
          'min-[761px]:sticky min-[761px]:top-0 min-[761px]:h-dvh min-[761px]:w-[220px] min-[761px]:shrink-0 min-[761px]:flex-col min-[761px]:overflow-y-auto min-[761px]:px-4 min-[761px]:py-7',
          'max-[760px]:border-line-strong max-[760px]:sticky max-[760px]:top-0 max-[760px]:z-10 max-[760px]:scrollbar-none max-[760px]:flex-row max-[760px]:items-center max-[760px]:gap-0.5 max-[760px]:overflow-x-auto max-[760px]:border-b max-[760px]:px-3 max-[760px]:py-2',
        )}
      >
        <Link
          to="/admin"
          aria-label="전자투표시스템 관리"
          className="text-ink flex shrink-0 items-center gap-2 px-3 pb-5 no-underline max-[760px]:py-0 max-[760px]:pr-2 max-[760px]:pl-0.5"
        >
          <LogoMark size={26} />
          <span className="text-base font-bold max-[760px]:hidden">전자투표시스템 관리</span>
        </Link>
        {items.map((item) => (
          <Link
            key={item.label}
            {...item.link}
            activeOptions={{ exact: item.exact ?? false }}
            className={cn(linkBase, 'text-ink-soft font-medium no-underline')}
            activeProps={{
              className: cn(linkBase, 'bg-accent-soft text-accent-strong font-bold no-underline'),
            }}
          >
            {item.label}
            {!!item.badge && (
              <span
                aria-label={`대기 ${item.badge}건`}
                className="bg-negative ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-[5px] text-[11px] leading-none font-bold text-white min-[761px]:ml-auto"
              >
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </Link>
        ))}
        {footer && (
          <div className="mt-auto flex flex-col gap-3 pt-6 max-[760px]:hidden">{footer}</div>
        )}
      </nav>
      <main className="box-border flex min-w-0 flex-1 flex-col gap-6 px-10 pt-10 pb-14 max-[760px]:gap-4 max-[760px]:px-4 max-[760px]:pt-5 max-[760px]:pb-10">
        <PageMotion className="min-w-0 gap-6 max-[760px]:gap-4">{children}</PageMotion>
        {footer && (
          <div className="mt-auto flex flex-col gap-3 pt-6 min-[761px]:hidden">{footer}</div>
        )}
      </main>
    </div>
  );
}

export namespace AdminShell {
  /** badge: 처리할 일이 있으면 그 건수. 0 이거나 없으면 배지를 그리지 않는다 */
  export type Item = { label: string; link: LinkProps; exact?: boolean; badge?: number };
  export type Props = { items: Item[]; footer?: ReactNode; children: ReactNode };
}

export function AdminHeader({ eyebrow, title, actions }: AdminHeader.Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-[7px]">
        {eyebrow && <span className="text-ink-2 text-sm">{eyebrow}</span>}
        <h1 className="m-0 text-[28px] leading-9 font-bold tracking-[-0.5px] max-[760px]:text-[22px] max-[760px]:leading-[30px]">
          {title}
        </h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export namespace AdminHeader {
  export type Props = { eyebrow?: ReactNode; title: ReactNode; actions?: ReactNode };
}

export function SectionTitle({ className, children }: { className?: string; children: ReactNode }) {
  return <h2 className={cn('m-0 text-[17px] leading-6 font-bold', className)}>{children}</h2>;
}
