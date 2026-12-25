import { describe, expect, test } from 'vitest';

import { HttpError } from '@/common/lib';

import {
  VISIBILITY_CHOICES,
  accessDenial,
  boardRecordNote,
  canSetVisibility,
  isNarrowing,
  isRestricted,
  publishAudience,
  shareNote,
  visibilityCaveat,
  visibilityChangeNote,
  visibilityLabel,
  visibilityOf,
  visibilitySettled,
} from './visibility';

describe('공개 범위', () => {
  test('옛 서버가 값을 주지 않으면 누구나 보는 선거로 다룬다', () => {
    expect(visibilityOf(undefined)).toBe('PUBLIC');
    expect(visibilityOf({})).toBe('PUBLIC');
    expect(visibilityOf({ visibility: 'ELECTORATE' })).toBe('ELECTORATE');
    expect(isRestricted({})).toBe(false);
    expect(isRestricted({ visibility: 'MEMBERS' })).toBe(true);
  });

  test('선택지는 넓은 것부터 셋이고, 이름과 설명에 가운뎃점을 쓰지 않는다', () => {
    expect(VISIBILITY_CHOICES.map((c) => c.value)).toEqual(['PUBLIC', 'MEMBERS', 'ELECTORATE']);
    expect(visibilityLabel('MEMBERS')).toBe('로그인한 사용자');
    expect(visibilityLabel('ELECTORATE')).toBe('선거인과 관리자만');
    for (const c of VISIBILITY_CHOICES) expect(c.label + c.description).not.toContain('·');
  });

  test('좁힌 범위에서는 바깥 사람이 결과를 스스로 확인할 수 없다고 알리고, 기록이 비밀이라고는 하지 않는다', () => {
    expect(visibilityCaveat('PUBLIC')).toBeNull();
    expect(visibilityCaveat('MEMBERS')).toContain(
      '로그인하지 않은 사람은 결과가 맞는지 스스로 확인할 수 없어요',
    );
    const electorate = visibilityCaveat('ELECTORATE')!;
    expect(electorate).toContain('선거인이 아닌 사람은 결과가 맞는지 스스로 확인할 수 없어요');
    expect(electorate).toContain('주소를 알게 된 사람에게까지 숨겨지지는 않아요');
    expect(boardRecordNote('PUBLIC')).toBeNull();
    expect(boardRecordNote('ELECTORATE')).toContain('선거인과 관리자에게만 공개돼요');
    expect(boardRecordNote('MEMBERS')).toContain('로그인한 사용자에게만 공개돼요');
  });
});

describe('공개 범위 바꾸기', () => {
  test('공표 전에는 좁히는 것도 넓히는 것도 된다', () => {
    for (const status of ['DRAFT', 'FROZEN', 'OPEN', 'CLOSED', 'TALLIED']) {
      expect(visibilitySettled(status)).toBe(false);
      expect(canSetVisibility(status, 'PUBLIC', 'ELECTORATE')).toBe(true);
      expect(canSetVisibility(status, 'ELECTORATE', 'PUBLIC')).toBe(true);
    }
  });

  test('결과를 공표했거나 끝난 선거는 넓히는 것만 된다', () => {
    for (const status of ['PUBLISHED', 'CLOSED_UNOPENED', 'CANCELLED', 'INVALIDATED']) {
      expect(visibilitySettled(status)).toBe(true);
      expect(canSetVisibility(status, 'PUBLIC', 'MEMBERS')).toBe(false);
      expect(canSetVisibility(status, 'MEMBERS', 'ELECTORATE')).toBe(false);
      expect(canSetVisibility(status, 'ELECTORATE', 'MEMBERS')).toBe(true);
      expect(canSetVisibility(status, 'MEMBERS', 'PUBLIC')).toBe(true);
      expect(canSetVisibility(status, 'MEMBERS', 'MEMBERS')).toBe(true);
    }
  });

  test('좁힐 때는 이미 받아 간 것을 되찾을 수 없다고 알린다', () => {
    expect(isNarrowing('PUBLIC', 'MEMBERS')).toBe(true);
    expect(isNarrowing('ELECTORATE', 'MEMBERS')).toBe(false);
    expect(visibilityChangeNote('PUBLIC', 'ELECTORATE')).toContain('되찾을 수는 없어요');
    expect(visibilityChangeNote('ELECTORATE', 'PUBLIC')).toContain('더 많은 사람이');
  });

  test('공표하면 누가 보게 되는지', () => {
    expect(publishAudience('PUBLIC')).toBe('누구나');
    expect(publishAudience('MEMBERS')).toBe('로그인한 사용자가');
    expect(publishAudience('ELECTORATE')).toBe('선거인과 관리자가');
  });
});

describe('링크를 공유할 때', () => {
  test('누구나 여는 페이지면 덧붙일 말이 없다', () => {
    expect(shareNote('PUBLIC', 'PUBLIC')).toBeNull();
    expect(shareNote('PUBLIC', undefined)).toBeNull();
  });

  test('선거와 투표율 페이지의 공개 범위 가운데 좁은 쪽을 따른다', () => {
    expect(shareNote('MEMBERS', 'PUBLIC')).toContain('로그인한 사용자만');
    expect(shareNote('ELECTORATE', 'PUBLIC')).toContain('선거인만');
    expect(shareNote('PUBLIC', 'ELECTORATE')).toContain('선거인만');
    expect(shareNote('MEMBERS', 'ELECTORATE')).toContain('선거인만');
  });

  test('명부 없는 선거에서는 로그인한 사용자가 모두 선거인이다', () => {
    expect(shareNote('ELECTORATE', 'PUBLIC', true)).toContain('로그인한 사용자만');
  });
});

describe('서버가 선거를 보여 주지 않을 때', () => {
  const http = (status: number, code = 'X') => new HttpError(status, code, '서버의 말');

  test('401 이면 로그인하고 돌아오게 한다', () => {
    const d = accessDenial(http(401, 'UNAUTHORIZED'), false)!;
    expect(d.kind).toBe('login');
    expect(d.title).toBe('로그인이 필요해요');
  });

  test('404 이고 로그인했으면 선거인에게만 공개된 선거일 수 있다고 알린다. 제목은 화면도 모른다', () => {
    const d = accessDenial(http(404, 'NOT_FOUND'), true)!;
    expect(d.kind).toBe('hidden');
    expect(d.title).toBe('선거를 찾을 수 없어요');
    expect(d.description).toContain('이 선거는 선거인에게만 공개돼요');
    expect(d.description).not.toContain('서버의 말');
  });

  test('404 이고 로그인하지 않았으면 로그인해서 다시 확인하게 한다', () => {
    const d = accessDenial(http(404, 'NOT_FOUND'), false)!;
    expect(d.kind).toBe('login');
    expect(d.description).toContain('로그인하고 다시 확인해 주세요');
  });

  test('그 밖의 오류는 이 화면이 다루지 않는다', () => {
    expect(accessDenial(http(403, 'NOT_ELIGIBLE'), true)).toBeNull();
    expect(accessDenial(http(500), true)).toBeNull();
    expect(accessDenial(new Error('끊김'), false)).toBeNull();
  });
});
