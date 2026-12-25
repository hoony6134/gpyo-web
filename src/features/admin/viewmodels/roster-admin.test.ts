import { describe, expect, it } from 'vitest';

import { HttpError } from '@/common/lib';

import {
  blockingElections,
  blockingReason,
  categoryLine,
  cleanGroupName,
  deleteConfirmed,
  deleteSummary,
  emailClearedNotice,
  filterMembers,
  groupNameError,
  hasEmail,
  rejectedMessage,
  rejectedWhere,
  sourceOf,
  uploadErrorMessage,
} from './roster-admin';

const check = {
  id: 'g1',
  deleted: false,
  versions: 3,
  memberCount: 1274,
  memberRows: 3819,
  detachedElections: 0,
  revokedGrants: 0,
};

describe('명단 이름', () => {
  it('앞뒤 공백을 떼고 이어진 공백을 하나로 줄인다', () => {
    expect(cleanGroupName('  2026-2   하우스 거주자 ')).toBe('2026-2 하우스 거주자');
  });

  it('비었거나 100자를 넘거나 같은 단체에 이미 있으면 알려 준다', () => {
    expect(groupNameError('   ')).toBe('명단 이름을 적어 주세요.');
    expect(groupNameError('가'.repeat(101))).toBe('명단 이름은 100자까지 적을 수 있어요.');
    expect(groupNameError(` ${'가'.repeat(100)} `)).toBeNull();
    expect(groupNameError(' 신입생  명단 ', ['신입생 명단'])).toBe(
      '같은 이름의 명단이 이미 있어요.',
    );
    expect(groupNameError('재학생 명단', ['신입생 명단'])).toBeNull();
  });
});

describe('명단 삭제', () => {
  it('명단 이름을 그대로 적어야 삭제할 수 있다', () => {
    expect(deleteConfirmed('', '2026-2 하우스 거주자')).toBe(false);
    expect(deleteConfirmed('2026-2 하우스', '2026-2 하우스 거주자')).toBe(false);
    expect(deleteConfirmed('2026-2 하우스 거주자', '2026-2 하우스 거주자')).toBe(true);
    expect(deleteConfirmed(' 2026-2 하우스 거주자 ', '2026-2 하우스 거주자')).toBe(true);
    expect(deleteConfirmed('2026-2 하우스 거주자!', '2026-2 하우스 거주자')).toBe(false);
  });

  it('확인 창은 몇 명이 있는지와 되돌릴 수 없다는 것을 알려 준다', () => {
    expect(deleteSummary(check)).toEqual([
      '이 명단에는 1,274명이 있어요. 버전 3개에 저장된 학번과 이름 3,819줄이 모두 지워져요.',
      '삭제하면 되돌릴 수 없어요.',
    ]);
    expect(deleteSummary({ ...check, detachedElections: 2, revokedGrants: 1 })).toEqual([
      '이 명단에는 1,274명이 있어요. 버전 3개에 저장된 학번과 이름 3,819줄이 모두 지워져요.',
      '이 명단으로 치르고 끝난 선거 2개의 선거인 명부와 결과는 그대로 남아요.',
      '이 명단에만 준 권한 1건도 함께 거둬요.',
      '삭제하면 되돌릴 수 없어요.',
    ]);
    expect(deleteSummary({ ...check, versions: 0, memberCount: 0, memberRows: 0 })[0]).toBe(
      '아직 올린 명단이 없는 빈 묶음이에요.',
    );
  });

  it('삭제를 막는 선거를 오류 본문에서 꺼낸다', () => {
    const blocked = new HttpError(409, 'ROSTER_IN_USE', '이 명단을 쓰는 선거가 있습니다.', {
      elections: [
        { id: 'e1', title: '제16대 I하우스장 선거', status: 'DRAFT', reason: 'DRAFT' },
        { id: 'e2', title: '제16대 G하우스장 선거', status: 'OPEN', reason: 'IN_PROGRESS' },
        { title: 'id 가 없는 항목' },
        null,
      ],
    });
    const list = blockingElections(blocked);
    expect(list).toEqual([
      { id: 'e1', title: '제16대 I하우스장 선거', status: 'DRAFT', reason: 'DRAFT' },
      { id: 'e2', title: '제16대 G하우스장 선거', status: 'OPEN', reason: 'IN_PROGRESS' },
    ]);
    expect(blockingReason(list![0])).toContain('초안');
    expect(blockingReason(list![1])).toContain('공표');
    expect(blockingElections(new HttpError(409, 'ROSTER_IN_USE', '본문이 비었다'))).toEqual([]);
    expect(blockingElections(new HttpError(409, 'GROUP_EXISTS', '다른 오류'))).toBeNull();
    expect(blockingElections(new Error('연결 실패'))).toBeNull();
  });
});

describe('명단 양식', () => {
  const file = new File(['x'], '호실배정표.xls');
  const housing =
    '동\t호실\t인실\tG/I/S/T\t거주현황\t\t\t\t제한\nA동\tG315호\t2인실\tG\t김지스트(20245001)';

  it('파일은 고른 양식과 함께 보내고, 자동이면 양식을 비워 서버가 고르게 한다', () => {
    expect(sourceOf({ file }, 'auto')).toEqual({ file });
    expect(sourceOf({ file }, 'housing')).toEqual({ file, template: 'housing' });
    expect(sourceOf({ file }, 'standard')).toEqual({ file, template: 'standard' });
  });

  it('붙여 넣은 글: 기본 양식은 행으로 나누고, 호실배정표는 글 그대로 보낸다', () => {
    expect(sourceOf({ text: '20245001, 김지스트' }, 'auto')).toEqual({
      rows: [{ studentId: '20245001', name: '김지스트' }],
    });
    expect(sourceOf({ text: housing }, 'auto')).toEqual({ text: housing, template: 'housing' });
    expect(sourceOf({ text: housing }, 'housing')).toEqual({ text: housing, template: 'housing' });
    expect(() => sourceOf({ text: '이름만 있는 줄' }, 'standard')).toThrow(
      '읽을 수 있는 줄이 없어요',
    );
  });

  it('고른 양식과 머리글이 맞지 않으면 맞아 보이는 양식을 알려 준다', () => {
    const e = (detected: unknown) =>
      new HttpError(400, 'ROSTER_HEADER_NOT_FOUND', '머리글을 찾을 수 없습니다.', { detected });
    expect(uploadErrorMessage(e('housing'))).toContain("'하우스 거주자' 양식으로 보여요");
    expect(uploadErrorMessage(e('standard'))).toContain("'기본' 양식으로 보여요");
    expect(uploadErrorMessage(e(null))).toContain('머리글 행을 찾지 못했어요');
    expect(uploadErrorMessage(new HttpError(400, 'ROSTER_EMPTY', '빈 명단'))).toBeNull();
  });
});

describe('미리 보기와 명단 표', () => {
  it('분류별 인원을 한 줄로 적고, 분류가 하나도 없으면 적지 않는다', () => {
    expect(
      categoryLine([
        { category: 'C', count: 212 },
        { category: 'G', count: 1040 },
        { category: null, count: 3 },
      ]),
    ).toBe('C 212명, G 1,040명, 분류 없음 3명');
    expect(categoryLine([{ category: null, count: 12 }])).toBeNull();
    expect(categoryLine([])).toBeNull();
  });

  it('메일 열 없이 다시 올려 메일이 지워질 때만 알린다', () => {
    const changes = { added: 0, removed: 0, changed: 0, emailCleared: 0 };
    expect(emailClearedNotice(changes)).toBeNull();
    expect(emailClearedNotice({ ...changes, emailCleared: 1271 })).toContain(
      '1,271명의 메일이 지워져요',
    );
  });

  it('거부된 줄은 호실이 있으면 호실로, 없으면 행 번호로 가리킨다', () => {
    expect(rejectedWhere({ row: 214 })).toBe('214행');
    expect(rejectedWhere({ row: 9, label: 'B동 T402호' })).toBe('B동 T402호');
    expect(
      rejectedMessage({ label: 'B동 T402호', message: 'B동 T402호: 하우스가 비어 있습니다.' }),
    ).toBe('하우스가 비어 있습니다.');
    expect(rejectedMessage({ message: '이름이 비어 있습니다.' })).toBe('이름이 비어 있습니다.');
  });

  it('메일 열은 한 명이라도 메일이 있을 때만 보인다', () => {
    expect(hasEmail([{ email: null }, { email: null }])).toBe(false);
    expect(hasEmail([{ email: null }, { email: 'a@gm.gist.ac.kr' }])).toBe(true);
    expect(hasEmail([])).toBe(false);
  });

  it('검색은 학번 전체나 이름으로 한다', () => {
    const members = [
      { studentId: '20245001', name: '김지스트' },
      { studentId: '20235002', name: '이과기' },
    ];
    expect(filterMembers(members, ' 20245001 ')).toEqual([members[0]]);
    expect(filterMembers(members, '과기')).toEqual([members[1]]);
    expect(filterMembers(members, '')).toEqual(members);
    expect(filterMembers(members, '2024****')).toEqual([]);
  });
});
