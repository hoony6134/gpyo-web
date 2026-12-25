import { createFileRoute } from '@tanstack/react-router';

import { OrgsPage } from '@/features/admin';
import { useMe } from '@/features/auth';

export const Route = createFileRoute('/admin/orgs')({
  component: RouteComponent,
});

function RouteComponent() {
  const me = useMe();
  return <OrgsPage userId={me.data?.user.id} grants={me.data?.grants} />;
}
