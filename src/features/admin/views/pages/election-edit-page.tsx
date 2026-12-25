import { Link } from '@tanstack/react-router';

import { AdminHeader, Card, Notice, PageSkeleton, buttonClass } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { useAdminStatus } from '@/features/admin/viewmodels';

import { ElectionFormPage } from './election-form-page';

/** 초안 고치기. 확정하기 전의 선거만 고칠 수 있다. */
export function ElectionEditPage({ id }: { id: string }) {
  const status = useAdminStatus(id);

  if (!status.data)
    return (
      <>
        <AdminHeader eyebrow="초안 고치기" title="투표 규칙을 고쳐 주세요" />
        <Card tone="admin">
          {status.isError ? (
            <span className="text-negative text-sm font-semibold">
              {errorMessage(status.error)}
            </span>
          ) : (
            <PageSkeleton />
          )}
        </Card>
      </>
    );

  if (status.data.status !== 'DRAFT')
    return (
      <>
        <AdminHeader eyebrow={status.data.title} title="이미 확정한 선거예요" />
        <Notice>
          확정한 선거는 설정을 고칠 수 없어요. 진행 현황에서 다음 일을 이어 가 주세요.
        </Notice>
        <Link
          to="/admin/elections/$id"
          params={{ id }}
          className={buttonClass({ variant: 'secondary', size: 'sm', className: 'self-start' })}
        >
          진행 현황으로
        </Link>
      </>
    );

  // 초안을 다시 불러와도 입력하던 내용이 지워지지 않게, 처음 받은 설정으로만 화면을 만든다
  return (
    <ElectionFormPage key={id} orgIds={[status.data.orgId]} edit={{ id, status: status.data }} />
  );
}
