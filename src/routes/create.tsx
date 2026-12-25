import { useState } from 'react';

import { Navigate, createFileRoute } from '@tanstack/react-router';

import { CenterState, VoterShell, buttonClass } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { CreateOrgPage } from '@/features/admin';
import { type Me, isSystemAdmin, orgIdsOf, requireSession, useMe } from '@/features/auth';

export const Route = createFileRoute('/create')({
  beforeLoad: ({ location }) => requireSession(location),
  component: CreateRoute,
});

/**
 * "투표 만들기"의 들머리. 관리하는 단체가 있으면 새 선거 화면으로, 없으면 단체부터 만든다.
 * 방금 단체를 만든 사람은 명단부터 올려야 하므로 명단 화면으로 보낸다.
 */
function CreateRoute() {
  const me = useMe();
  if (me.data) return <CreateFlow me={me.data} />;
  return (
    <VoterShell as="main">
      {me.isError ? (
        <CenterState
          title="불러오지 못했어요"
          description={errorMessage(me.error)}
          action={
            <button
              type="button"
              onClick={() => void me.refetch()}
              className={buttonClass({ size: 'sm' })}
            >
              다시 시도
            </button>
          }
        />
      ) : (
        <CenterState loading />
      )}
    </VoterShell>
  );
}

function CreateFlow({ me }: { me: Me }) {
  const hasOrg = orgIdsOf(me.grants).length > 0;
  // 처음 들어왔을 때 이미 단체가 있었는지
  const [hadOrg] = useState(hasOrg);
  if (hasOrg) return <Navigate to={hadOrg ? '/admin/elections/new' : '/admin/roster'} replace />;
  return <CreateOrgPage selfAdminUserId={isSystemAdmin(me.grants) ? me.user.id : undefined} />;
}
