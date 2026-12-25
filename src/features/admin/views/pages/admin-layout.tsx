import { type ReactNode } from 'react';

import { Link } from '@tanstack/react-router';

import { AdminShell, buttonClass } from '@/common/components';

const items: AdminShell.Item[] = [
  { label: '홈', link: { to: '/admin' }, exact: true },
  { label: '선거', link: { to: '/admin/elections' } },
  { label: '명단', link: { to: '/admin/roster' } },
  { label: '수동 승인', link: { to: '/admin/approvals' } },
  { label: '권한', link: { to: '/admin/access' } },
];

export function AdminLayout({ userName, roleLabel, children }: AdminLayout.Props) {
  return (
    <AdminShell
      items={items}
      footer={
        <>
          <div className="bg-bg text-ink-2 max-[760px]:bg-surface w-full rounded-[10px] p-3 text-[13px] leading-[18px]">
            {userName}
            <br />
            <span className="text-ink font-semibold">{roleLabel}</span>
          </div>
          <Link to="/" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            ← 투표로 돌아가기
          </Link>
        </>
      }
    >
      {children}
    </AdminShell>
  );
}

export namespace AdminLayout {
  export type Props = { userName: string; roleLabel: string; children: ReactNode };
}
