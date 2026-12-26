import { createFileRoute, notFound } from '@tanstack/react-router';

import { env } from '@/common/lib';
import { DevLoginPage } from '@/features/auth';

// 빌드할 때 정해지는 값이다. 운영 빌드(VITE_AUTH_MODE 가 dev 가 아님)에서는 아래 조건이 거짓으로 굳어
// 개발용 로그인 화면의 코드가 묶음에서 빠진다. 라우트 자체는 남아 없는 페이지로 답한다.
const DEV_AUTH = import.meta.env.VITE_AUTH_MODE === 'dev';

export const Route = createFileRoute('/dev-login')({
  validateSearch: (search: Record<string, unknown>): { next?: string } =>
    typeof search.next === 'string' ? { next: search.next } : {},
  // VITE_AUTH_MODE=dev 가 아니면 없는 페이지다
  beforeLoad: () => {
    if (!env.devAuth) throw notFound();
  },
  component: DEV_AUTH ? RouteComponent : undefined,
});

function RouteComponent() {
  return <DevLoginPage next={Route.useSearch().next} />;
}
