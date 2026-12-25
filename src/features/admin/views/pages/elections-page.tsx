import { Link } from '@tanstack/react-router';

import { AdminHeader, Card, Pill, buttonClass } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatShort } from '@/common/utils';
import { statusBadge, useElections } from '@/features/election';

/** 선거 목록. 눌러서 진행 현황으로 간다. */
export function ElectionsPage() {
  const { data: all, isPending, isError, error } = useElections();
  // 관리 권한이 있는 선거만. 내가 선거인이거나 개표 위원일 뿐인 선거는 투표 화면에서 본다.
  const data = all?.filter((e) => e.canManage);
  return (
    <>
      <AdminHeader
        title="선거"
        actions={
          <Link to="/admin/elections/new" className={buttonClass({ size: 'sm' })}>
            새 선거 만들기
          </Link>
        }
      />
      <Card tone="admin" as="section" className="flex flex-col py-2">
        {isPending && <p className="text-ink-2 m-0 py-4 text-sm">불러오는 중이에요.</p>}
        {isError && (
          <p className="text-negative m-0 py-4 text-sm font-semibold">{errorMessage(error)}</p>
        )}
        {data?.length === 0 && <p className="text-ink-2 m-0 py-4 text-sm">아직 선거가 없어요.</p>}
        {data?.map((e) => {
          const badge = statusBadge(e.status);
          return (
            <Link
              key={e.id}
              to="/admin/elections/$id"
              params={{ id: e.id }}
              className="border-line text-ink flex items-center justify-between gap-3 border-b py-4 no-underline last:border-b-0"
            >
              <div className="flex min-w-0 flex-col gap-[5px]">
                <span className="text-[15px] font-semibold">{e.title}</span>
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  {formatShort(e.opensAt)} – {formatShort(e.closesAt)}
                </span>
              </div>
              <Pill tone={badge.tone}>{badge.label}</Pill>
            </Link>
          );
        })}
      </Card>
    </>
  );
}
