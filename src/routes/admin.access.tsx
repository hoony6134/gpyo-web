import { createFileRoute } from '@tanstack/react-router';

import { AccessPage } from '@/features/admin';
import { useMe } from '@/features/auth';

export const Route = createFileRoute('/admin/access')({
  component: RouteComponent,
});

function RouteComponent() {
  const me = useMe();
  return <AccessPage userId={me.data?.user.id} grants={me.data?.grants} />;
}
