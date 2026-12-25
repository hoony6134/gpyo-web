import { type Grant, type Me, type Role } from '@/features/auth/models';

const labels: Record<Role, string> = {
  SYSTEM_ADMIN: '시스템 관리자',
  ORG_ADMIN: '단체 관리자',
  ELECTION_ADMIN: '선거 관리자',
  ROSTER_MANAGER: '명부 담당',
  ELIGIBILITY_REVIEWER: '자격 심사자',
  TRUSTEE: '개표 위원',
  OBSERVER: '참관인',
  AUDITOR: '감사',
};

export const roleName = (role: Role): string => labels[role];

/** 내가 시스템 관리자인지 */
export const isSystemAdmin = (grants: Grant[] | undefined): boolean =>
  !!grants?.some((g) => g.role === 'SYSTEM_ADMIN' && g.resourceType === 'SYSTEM');

/** 관리 화면에 볼 것이 있는지: 받은 권한이 있거나, 단체 없이 투표를 만든 적이 있다 */
export const canManageAny = (me: Pick<Me, 'grants' | 'personalSpace'> | undefined): boolean =>
  !!me && (me.grants.length > 0 || !!me.personalSpace);

/** 메뉴 아래에 보여 줄 내 역할. 받은 권한이 없어도 단체 없이 만든 투표는 관리할 수 있다. */
export function roleLabel(grants: Grant[] | undefined, personalSpace = false): string {
  const role = grants?.find((g) => g.role)?.role;
  if (role) return labels[role];
  return personalSpace ? '내 투표 관리' : '권한 없음';
}

/** 내가 권한을 받은 단체의 id. 이름은 권한 부여에 들어 있지 않다(GET /orgs 로 찾는다). */
export function orgIdsOf(grants: Grant[] | undefined): string[] {
  const ids = new Set<string>();
  for (const g of grants ?? [])
    if (g.resourceType === 'ORGANIZATION' && g.resourceId) ids.add(g.resourceId);
  return [...ids];
}
