import { Navigate, createFileRoute } from '@tanstack/react-router';

import { requireSession } from '@/features/auth';

export const Route = createFileRoute('/create')({
  beforeLoad: ({ location }) => requireSession(location),
  component: CreateRoute,
});

/**
 * "투표 만들기"의 들머리. 단체가 없어도 투표를 만들 수 있으므로 바로 새 선거 화면으로 간다.
 * 단체는 선거인 명부를 쓸 때만 필요하고, 그때 그 화면에서 만들러 간다.
 */
function CreateRoute() {
  return <Navigate to="/admin/elections/new" replace />;
}
