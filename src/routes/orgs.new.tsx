import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { CreateOrgPage } from '@/features/admin';
import { isSystemAdmin, requireSession, useMe } from '@/features/auth';

export const Route = createFileRoute('/orgs/new')({
  beforeLoad: ({ location }) => requireSession(location),
  component: RouteComponent,
});

/** 단체를 하나 더 만든다. 이미 단체가 있는 사람도 여기로 온다. 만들고 나면 명단 화면으로 간다. */
function RouteComponent() {
  const me = useMe();
  const navigate = useNavigate();
  return (
    <CreateOrgPage
      selfAdminUserId={me.data && isSystemAdmin(me.data.grants) ? me.data.user.id : undefined}
      onCreated={() => void navigate({ to: '/admin/roster' })}
    />
  );
}
