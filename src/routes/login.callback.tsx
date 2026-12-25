import { createFileRoute } from '@tanstack/react-router';

import { LoginCallbackPage } from '@/features/auth';

type Search = { code?: string; state?: string; error?: string };
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

export const Route = createFileRoute('/login/callback')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    code: str(search.code),
    state: str(search.state),
    error: str(search.error),
  }),
  component: RouteComponent,
});

function RouteComponent() {
  return <LoginCallbackPage {...Route.useSearch()} />;
}
