import { createFileRoute } from '@tanstack/react-router';

import { requireSession } from '@/features/auth';
import { ConfirmPage } from '@/features/election';

export const Route = createFileRoute('/elections/$id/confirm')({
  beforeLoad: ({ location }) => requireSession(location),
  component: RouteComponent,
});

function RouteComponent() {
  return <ConfirmPage id={Route.useParams().id} />;
}
