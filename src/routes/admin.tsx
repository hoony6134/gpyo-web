import { Outlet, createFileRoute } from '@tanstack/react-router';

import { AdminLayout } from '@/features/admin';
import { requireSession, roleLabel, useMe, useSession } from '@/features/auth';

export const Route = createFileRoute('/admin')({
  beforeLoad: ({ location }) => requireSession(location),
  component: AdminRoute,
});

function AdminRoute() {
  const session = useSession();
  const me = useMe();
  return (
    <AdminLayout
      userName={session?.user.name ?? ''}
      roleLabel={roleLabel(me.data?.grants, me.data?.personalSpace)}
    >
      <Outlet />
    </AdminLayout>
  );
}
