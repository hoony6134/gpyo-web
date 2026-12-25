import { type Grant, type Role } from '@/features/auth/models';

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

/** 메뉴 아래에 보여 줄 내 역할 */
export function roleLabel(grants: Grant[] | undefined): string {
  const role = grants?.find((g) => g.role)?.role;
  return role ? labels[role] : '권한 없음';
}

/** 내가 관리 권한을 가진 단체 */
export function orgsOf(grants: Grant[] | undefined): { id: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const g of grants ?? [])
    if (g.resourceType === 'ORGANIZATION' && g.resourceId)
      seen.set(g.resourceId, g.resourceName ?? g.resourceId);
  return [...seen].map(([id, name]) => ({ id, name }));
}
