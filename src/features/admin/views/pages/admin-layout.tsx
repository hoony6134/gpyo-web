import { type ReactNode } from 'react';

import { AdminShell } from '@/common/components';

const items: AdminShell.Item[] = [
  { label: '홈', link: { to: '/admin' }, exact: true },
  { label: '선거', link: { to: '/admin/elections' } },
  { label: '명단', link: { to: '/admin/roster' } },
  { label: '수동 승인', link: { to: '/admin/approvals' } },
  { label: '권한', link: { to: '/admin/access' } },
  { label: '투표 화면', link: { to: '/' }, exact: true },
];

export function AdminLayout({ userName, roleLabel, children }: AdminLayout.Props) {
  return (
    <AdminShell
      items={items}
      footer={
        <>
          {userName}
          <br />
          <span className="text-ink font-semibold">{roleLabel}</span>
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
