import { describe, expect, it } from 'vitest';

import { type Grant } from '@/features/auth/models';

import { canManageAny, roleLabel } from './grants';

const grant: Grant = {
  id: 'g1',
  userId: 'u1',
  role: 'ORG_ADMIN',
  permission: null,
  resourceType: 'ORGANIZATION',
  resourceId: 'o1',
  expiresAt: null,
};

describe('단체 없이 투표를 만든 사람', () => {
  it('권한 부여가 없어도 관리 화면으로 갈 수 있다', () => {
    expect(canManageAny({ grants: [], personalSpace: true })).toBe(true);
    expect(canManageAny({ grants: [] })).toBe(false);
    expect(canManageAny({ grants: [grant] })).toBe(true);
    expect(canManageAny(undefined)).toBe(false);
  });

  it('역할 이름은 받은 권한이 먼저이고, 없으면 투표를 만든 사람이다', () => {
    expect(roleLabel([grant], true)).toBe('단체 관리자');
    expect(roleLabel([], true)).toBe('내 투표 관리');
    expect(roleLabel([], false)).toBe('권한 없음');
  });
});
