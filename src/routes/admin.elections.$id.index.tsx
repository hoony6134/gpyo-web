import { createFileRoute } from '@tanstack/react-router';

import { ElectionAdminPage } from '@/features/admin';
import { useSession } from '@/features/auth';

export const Route = createFileRoute('/admin/elections/$id/')({
  component: RouteComponent,
});

function RouteComponent() {
  const session = useSession();
  return <ElectionAdminPage id={Route.useParams().id} userId={session?.user.id ?? ''} />;
}
