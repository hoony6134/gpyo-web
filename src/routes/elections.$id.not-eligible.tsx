import { createFileRoute } from '@tanstack/react-router';

import { requireSession, useSession } from '@/features/auth';
import { NotEligiblePage } from '@/features/election';

export const Route = createFileRoute('/elections/$id/not-eligible')({
  beforeLoad: ({ location }) => requireSession(location),
  component: NotEligibleRoute,
});

function NotEligibleRoute() {
  const session = useSession();
  return <NotEligiblePage id={Route.useParams().id} studentId={session?.user.studentId} />;
}
