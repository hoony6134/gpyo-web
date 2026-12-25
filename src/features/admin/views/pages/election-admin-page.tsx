import { AdminHeader, Card, Notice, PageSkeleton, Pill } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { electionCan, participationHeld, useAdminStatus } from '@/features/admin/viewmodels';
import { isOpenElectorate, statusBadge, useElectionInfo } from '@/features/election';

import {
  ElectionActionsSection,
  ElectionGrantsSection,
  ElectionRequestsSection,
  ElectorateSection,
  ParticipantsSection,
  ParticipationSection,
} from '../components';
import { MonitorPage } from './monitor-page';

/** 참여 현황을 볼 수 있는 상태: 투표가 시작된 뒤부터 */
const STARTED = ['OPEN', 'CLOSED', 'TALLIED', 'PUBLISHED', 'CLOSED_UNOPENED', 'INVALIDATED'];

/**
 * 선거 하나의 관리 화면. 이 선거에서 내가 가진 권한(me.permissions)에 맞는 부분만 보여 준다:
 * 진행 현황과 설정은 선거 관리자와 참관인에게, 수동 승인은 심사 권한이 있는 사람에게, 권한 관리는 단체 관리자에게.
 * 이 선거에만 역할을 받은 사람도 여기로 들어와 맡은 일을 한다.
 */
export function ElectionAdminPage({ id, userId }: ElectionAdminPage.Props) {
  const info = useElectionInfo(id);
  const election = info.data;
  // 명부 없는 선거에서 명단과 대조하려면 선거를 연 단체를 알아야 한다. 진행 현황을 볼 수 있는 사람만 받는다.
  // 단체 없이 만든 투표에는 대조할 명단이 없다.
  const orgId = useAdminStatus(
    id,
    !!election &&
      isOpenElectorate(election) &&
      !election.org?.personal &&
      electionCan(election.me.permissions).monitor &&
      electionCan(election.me.permissions).participation,
  ).data?.orgId;

  if (!election)
    return (
      <>
        <AdminHeader title="선거 관리" />
        <Card tone="admin">
          {info.isError ? (
            <span className="text-negative text-sm font-semibold">{errorMessage(info.error)}</span>
          ) : (
            <PageSkeleton />
          )}
        </Card>
      </>
    );

  const can = electionCan(election.me.permissions);
  const badge = statusBadge(election.status);
  // 명부 없는 선거에는 선거인 명부도, 명부에 넣어 달라는 이의신청도 없다. 대신 참여자를 살펴본다.
  const openElectorate = isOpenElectorate(election);
  const heldUntil = participationHeld(election) ? election.closesAt : undefined;
  const started = STARTED.includes(election.status);
  const nothing =
    !can.monitor && !can.review && !can.electorate && !can.grants && !can.actions && !can.edit;

  return (
    <>
      {can.monitor ? (
        <MonitorPage id={id} userId={userId} can={can} />
      ) : (
        <AdminHeader
          eyebrow={election.title}
          title="이 선거에서 맡은 일"
          actions={<Pill tone={badge.tone}>{badge.label}</Pill>}
        />
      )}
      {nothing && <Notice>이 선거를 관리할 권한이 없어요.</Notice>}
      {can.electorate && !openElectorate && <ElectorateSection id={id} title={election.title} />}
      {can.review && !openElectorate && <ElectionRequestsSection id={id} />}
      {can.participation && started && !openElectorate && (
        <ParticipationSection id={id} heldUntil={heldUntil} />
      )}
      {can.participation && started && openElectorate && (
        <ParticipantsSection id={id} orgId={orgId} heldUntil={heldUntil} />
      )}
      {can.actions && <ElectionActionsSection id={id} />}
      {can.grants && <ElectionGrantsSection id={id} personal={election.org?.personal} />}
    </>
  );
}

export namespace ElectionAdminPage {
  export type Props = { id: string; userId: string };
}
