import { createFileRoute } from '@tanstack/react-router';

import { requireSession } from '@/features/auth';
import { DetailPage } from '@/features/election';

export const Route = createFileRoute('/elections/$id/')({
  beforeLoad: ({ location }) => requireSession(location),
  component: RouteComponent,
});

function RouteComponent() {
  return <DetailPage id={Route.useParams().id} />;
}
