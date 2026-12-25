import { useEffect } from 'react';

import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { LoginPage, logout, safeReturnTo, useMe, useSession } from '@/features/auth';
import { HomePage } from '@/features/election';

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): { next?: string } =>
    typeof search.next === 'string' ? { next: search.next } : {},
  component: IndexRoute,
});

function IndexRoute() {
  const { next } = Route.useSearch();
  const session = useSession();
  const me = useMe();
  const navigate = useNavigate();
  const target = session && next ? safeReturnTo(next) : '/';

  // 로그인한 채로 ?next= 가 붙어 들어오면 그 화면으로 보낸다
  useEffect(() => {
    if (target !== '/') void navigate({ href: target, replace: true });
  }, [target, navigate]);

  if (!session) return <LoginPage next={next} />;
  if (target !== '/') return null;
  return (
    <HomePage
      userName={session.user.name}
      canManage={(me.data?.grants.length ?? 0) > 0}
      onLogout={logout}
    />
  );
}
