import { createFileRoute, notFound } from '@tanstack/react-router';

import { env } from '@/common/lib';
import { DevLoginPage } from '@/features/auth';

export const Route = createFileRoute('/dev-login')({
  validateSearch: (search: Record<string, unknown>): { next?: string } =>
    typeof search.next === 'string' ? { next: search.next } : {},
  // VITE_AUTH_MODE=dev 가 아니면 없는 페이지다
  beforeLoad: () => {
    if (!env.devAuth) throw notFound();
  },
  component: RouteComponent,
});

function RouteComponent() {
  return <DevLoginPage next={Route.useSearch().next} />;
}
