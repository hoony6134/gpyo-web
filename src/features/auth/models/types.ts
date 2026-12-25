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
  id: string;
  userId: string;
  /** role 과 permission 중 하나만 있다 */
  role: Role | null;
  permission: string | null;
  resourceType: ResourceType;
  /** SYSTEM 이면 null */
  resourceId: string | null;
  note?: string | null;
  expiresAt: string | null;
};

/** GET /me */
export type Me = { user: SessionUser; grants: Grant[] };

export type DevLoginInput = { studentId: string; name: string; email: string };
