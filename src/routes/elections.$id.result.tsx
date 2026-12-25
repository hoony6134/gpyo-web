import { createFileRoute } from '@tanstack/react-router';

import { requireSession } from '@/features/auth';
import { ResultPage } from '@/features/election';

export const Route = createFileRoute('/elections/$id/result')({
  beforeLoad: ({ location }) => requireSession(location),
  component: RouteComponent,
});

function RouteComponent() {
  return <ResultPage id={Route.useParams().id} />;
}
