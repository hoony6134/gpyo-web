import { createFileRoute } from '@tanstack/react-router';

import { requireSession } from '@/features/auth';
import { BallotPage } from '@/features/election';

export const Route = createFileRoute('/elections/$id/vote')({
  beforeLoad: ({ location }) => requireSession(location),
  component: RouteComponent,
});

function RouteComponent() {
  return <BallotPage id={Route.useParams().id} />;
}
