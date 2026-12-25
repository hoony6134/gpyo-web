import { createFileRoute } from '@tanstack/react-router';

import { TallyPage } from '@/features/admin';

export const Route = createFileRoute('/admin/elections/$id/tally')({
  component: RouteComponent,
});

function RouteComponent() {
  return <TallyPage id={Route.useParams().id} />;
}
