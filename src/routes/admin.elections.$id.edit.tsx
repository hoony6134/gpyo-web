import { createFileRoute } from '@tanstack/react-router';

import { ElectionEditPage } from '@/features/admin';

export const Route = createFileRoute('/admin/elections/$id/edit')({
  component: RouteComponent,
});

function RouteComponent() {
  return <ElectionEditPage id={Route.useParams().id} />;
}
