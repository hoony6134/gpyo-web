import { createFileRoute } from '@tanstack/react-router';

import { RosterPage } from '@/features/admin';
import { orgIdsOf, useMe } from '@/features/auth';

export const Route = createFileRoute('/admin/roster')({
  component: RosterRoute,
});

function RosterRoute() {
  const me = useMe();
  if (me.isPending) return null;
  return <RosterPage orgIds={orgIdsOf(me.data?.grants)} />;
}
