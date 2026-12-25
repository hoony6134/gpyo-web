import { createFileRoute } from '@tanstack/react-router';

import { requireSession } from '@/features/auth';
import { VerifyPage } from '@/features/election';

export const Route = createFileRoute('/verify')({
  validateSearch: (search: Record<string, unknown>): { election?: string } =>
    typeof search.election === 'string' ? { election: search.election } : {},
  beforeLoad: ({ location }) => requireSession(location),
  component: RouteComponent,
});

function RouteComponent() {
  return <VerifyPage electionId={Route.useSearch().election} />;
}
