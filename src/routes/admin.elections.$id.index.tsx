import { createFileRoute } from '@tanstack/react-router';

import { MonitorPage } from '@/features/admin';

export const Route = createFileRoute('/admin/elections/$id/')({
  component: RouteComponent,
});

function RouteComponent() {
  return <MonitorPage id={Route.useParams().id} />;
}
