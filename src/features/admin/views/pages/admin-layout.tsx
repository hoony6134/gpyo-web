import { type ReactNode, useState } from 'react';

import { Link } from '@tanstack/react-router';

import { AdminShell, Button, buttonClass, toast } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { checkForUpdate } from '@/features/pwa/viewmodels';

const items: AdminShell.Item[] = [
  { label: '홈', link: { to: '/admin' }, exact: true },
  { label: '선거', link: { to: '/admin/elections' } },
  { label: '명단', link: { to: '/admin/roster' } },
  { label: '수동 승인', link: { to: '/admin/approvals' } },
  { label: '단체', link: { to: '/admin/orgs' } },
  { label: '권한과 감사 로그', link: { to: '/admin/access' } },
];

export function AdminLayout({ userName, roleLabel, children }: AdminLayout.Props) {
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    try {
      const result = await checkForUpdate();
      if (result === 'latest') toast('최신 버전이에요');
      else if (result === 'unavailable')
        toast('이 브라우저에서는 확인할 수 없어요. 새로 고침해 주세요.');
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setChecking(false);
    }
  };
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
          <Button variant="secondary" size="sm" disabled={checking} onClick={check}>
            {checking ? '확인하는 중이에요' : '업데이트 확인'}
          </Button>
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
