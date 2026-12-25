import { describe, expect, it } from 'vitest';

import { HttpError } from '@/common/lib';

import {
  type MyGrant,
  accessErrorMessage,
  accessOf,
  auditActionLabel,
  auditDetailText,
  orgNameError,
  quotaReached,
  quotaRequestError,
  scopeChoices,
} from './use-access';

const grant = (g: Partial<MyGrant>): MyGrant => ({
  role: null,
  permission: null,
  resourceType: 'ORGANIZATION',
  resourceId: 'org1',
  ...g,
});
const orgs = [
  { id: 'org1', slug: 'house', name: '하우스연합회', verified: true },
  { id: 'org2', slug: 'photo', name: '사진 동아리', verified: false },
];

describe('권한 화면에서 할 수 있는 일', () => {
  it('단체 관리자는 자기 단체의 권한만 다루고 전체 기록은 보지 못한다', () => {
    const access = accessOf([grant({ role: 'ORG_ADMIN' })]);
    expect(access).toEqual({ systemAdmin: false, systemAudit: false, managedOrgIds: ['org1'] });
    const choices = scopeChoices(access, orgs);
    expect(choices.map((c) => c.label)).toEqual(['하우스연합회']);
    expect(choices[0].roles).toContain('ELECTION_ADMIN');
    expect(choices[0].roles).not.toContain('SYSTEM_ADMIN');
    expect(choices[0].roles).not.toContain('TRUSTEE');
  });

  it('시스템 관리자는 시스템과 모든 단체를 보지만, 남의 단체에는 관리자와 감사만 줄 수 있다', () => {
    const access = accessOf([
      grant({ role: 'SYSTEM_ADMIN', resourceType: 'SYSTEM', resourceId: null }),
      grant({ role: 'ORG_ADMIN' }),
    ]);
    expect(access.systemAdmin).toBe(true);
    expect(access.systemAudit).toBe(true);
    const choices = scopeChoices(access, orgs);
    expect(choices.map((c) => c.key)).toEqual(['org1', 'SYSTEM', 'org2']);
    expect(choices[1].scope).toEqual({ resourceType: 'SYSTEM', resourceId: null });
    expect(choices[1].roles).toEqual(['SYSTEM_ADMIN', 'AUDITOR']);
    expect(choices[2].roles).toEqual(['ORG_ADMIN', 'AUDITOR']);
  });

  it('권한을 관리할 수 없는 역할에는 고를 범위가 없다', () => {
    const access = accessOf([
      grant({ role: 'ROSTER_MANAGER' }),
      grant({ role: 'ELECTION_ADMIN', resourceType: 'ELECTION', resourceId: 'e1' }),
      grant({ role: 'AUDITOR', resourceType: 'SYSTEM', resourceId: null }),
    ]);
    expect(access.managedOrgIds).toEqual([]);
    expect(access.systemAdmin).toBe(false);
    expect(access.systemAudit).toBe(true);
    expect(scopeChoices(access, orgs)).toEqual([]);
    expect(accessOf(undefined).managedOrgIds).toEqual([]);
  });

  it('개별 권한 grant.manage 로도 단체의 권한을 다룬다', () => {
    expect(accessOf([grant({ permission: 'grant.manage' })]).managedOrgIds).toEqual(['org1']);
  });
});

describe('안내 문구', () => {
  it('403 은 무엇을 하면 되는지로 바꿔 알려 준다', () => {
    expect(
      accessErrorMessage(new HttpError(403, 'FORBIDDEN', '이 작업을 할 권한이 없습니다.')),
    ).toBe('이 일을 할 권한이 없어요. 단체 관리자에게 권한을 받아 주세요.');
    expect(accessErrorMessage(new HttpError(403, 'GRANT_EXCEEDS_OWN', 'x'))).toBe(
      '내가 가진 것보다 큰 권한은 줄 수 없어요.',
    );
    expect(accessErrorMessage(new HttpError(403, 'ORG_LIMIT', '10개까지예요.'))).toMatch(
      /한도를 늘려 달라고 요청/,
    );
    expect(accessErrorMessage(new HttpError(409, 'ORG_EXISTS', '이미 있어요.'))).toBe(
      '이미 있어요.',
    );
  });

  it('단체 이름은 앞뒤 공백을 빼고 2~40자', () => {
    expect(orgNameError(' 가 ')).toMatch(/2자 이상/);
    expect(orgNameError('동아리')).toBeNull();
    expect(orgNameError('가'.repeat(40))).toBeNull();
    expect(orgNameError('가'.repeat(41))).toMatch(/40자까지/);
  });

  it('한도 요청은 지금 한도보다 크고 최대 이하인 수와 사유가 있어야 한다', () => {
    const q = { quota: 10, max: 100 };
    expect(quotaRequestError({ reason: '행사', requested: '10' }, q)).toMatch(/10개보다 큰 수/);
    expect(quotaRequestError({ reason: '행사', requested: '열' }, q)).toMatch(/큰 수/);
    expect(quotaRequestError({ reason: '행사', requested: '101' }, q)).toMatch(/100개까지/);
    expect(quotaRequestError({ reason: '  ', requested: '20' }, q)).toMatch(/왜 더 필요한지/);
    expect(quotaRequestError({ reason: '행사', requested: '20' }, q)).toBeNull();
    expect(quotaReached({ quota: 10, used: 10, unlimited: false })).toBe(true);
    expect(quotaReached({ quota: 10, used: 9, unlimited: false })).toBe(false);
    expect(quotaReached({ quota: 10, used: 30, unlimited: true })).toBe(false);
    expect(quotaReached(undefined)).toBe(false);
  });

  it('감사 로그의 행위와 내용', () => {
    expect(auditActionLabel('election.freeze')).toBe('선거를 확정했어요');
    expect(auditActionLabel('election.close.denied')).toBe('거부됨: 선거 마감');
    expect(auditActionLabel('token.issue.denied')).toBe('거부됨: 투표권 발급');
    expect(auditActionLabel('something.new')).toBe('something.new');
    expect(auditDetailText(null)).toBe('');
    expect(auditDetailText({ slug: 'house', grantId: null, hash: 'ab'.repeat(32), n: 3 })).toBe(
      `slug: house, hash: ${'ab'.repeat(12)}…, n: 3`,
    );
  });
});
