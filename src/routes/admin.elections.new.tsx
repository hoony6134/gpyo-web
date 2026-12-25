import { createFileRoute } from '@tanstack/react-router';

import { ElectionFormPage } from '@/features/admin';
import { orgIdsOf, useMe } from '@/features/auth';

export const Route = createFileRoute('/admin/elections/new')({
  component: NewElectionRoute,
});

function NewElectionRoute() {
  const me = useMe();
  if (me.isPending) return null;
  return <ElectionFormPage orgIds={orgIdsOf(me.data?.grants)} />;
}
