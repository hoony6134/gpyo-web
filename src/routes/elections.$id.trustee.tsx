import { createFileRoute } from '@tanstack/react-router';

import { requireSession } from '@/features/auth';
import { TrusteePage } from '@/features/trustee';

export const Route = createFileRoute('/elections/$id/trustee')({
  beforeLoad: ({ location }) => requireSession(location),
  component: TrusteeRoute,
});

function TrusteeRoute() {
  return <TrusteePage id={Route.useParams().id} />;
}
