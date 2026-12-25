import { createFileRoute } from '@tanstack/react-router';

import { requireSession, useSession } from '@/features/auth';
import { TrusteePage } from '@/features/trustee';

export const Route = createFileRoute('/elections/$id/trustee')({
  beforeLoad: ({ location }) => requireSession(location),
  component: TrusteeRoute,
});

function TrusteeRoute() {
  const session = useSession();
  return <TrusteePage id={Route.useParams().id} userId={session?.user.id ?? ''} />;
}
