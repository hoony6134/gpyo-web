import { type Session, type SessionUser } from '@/common/lib';

export type { Session, SessionUser };

export type Role =
  | 'SYSTEM_ADMIN'
  | 'ORG_ADMIN'
  | 'ELECTION_ADMIN'
  | 'ROSTER_MANAGER'
  | 'ELIGIBILITY_REVIEWER'
  | 'TRUSTEE'
  | 'OBSERVER'
  | 'AUDITOR';

export type ResourceType = 'SYSTEM' | 'ORGANIZATION' | 'ELECTION_EVENT' | 'ELECTION' | 'GROUP';

export type Grant = {
  id?: string;
  role: Role | null;
  permission?: string | null;
  resourceType: ResourceType;
  resourceId: string | null;
  /** 규약에는 없다. 서버가 주면 메뉴에 단체 이름을 보여 준다. */
  resourceName?: string | null;
  expiresAt?: string | null;
};

/** GET /me */
export type Me = { user: SessionUser; grants: Grant[] };

export type DevLoginInput = { studentId: string; name: string; email: string };
