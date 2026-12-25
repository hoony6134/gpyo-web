import { createFileRoute } from '@tanstack/react-router';

import { requireSession } from '@/features/auth';
import { DonePage } from '@/features/election';

export const Route = createFileRoute('/elections/$id/done')({
  beforeLoad: ({ location }) => requireSession(location),
  component: RouteComponent,
});

function RouteComponent() {
  return <DonePage id={Route.useParams().id} />;
}
