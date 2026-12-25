import { describe, expect, it } from 'vitest';

import { looksLikeHousing, parseRosterText, parseStudentIds, rejectedCsv } from './roster';

describe('명단 붙여넣기', () => {
  it('쉼표·탭으로 나뉜 줄을 읽고 머리글과 빈 줄은 건너뛴다', () => {
    const rows = parseRosterText(
      '학번,이름,메일,분류\n20245001, 김지스트, kim@gm.gist.ac.kr, G\n\n20235002\t이과기\n',
    );
    expect(rows).toEqual([
      { studentId: '20245001', name: '김지스트', email: 'kim@gm.gist.ac.kr', category: 'G' },
      { studentId: '20235002', name: '이과기' },
    ]);
  });

  it('메일 없이 학번, 이름(, 분류)만 적어도 되고, @ 가 든 칸만 메일로 읽는다', () => {
    expect(
      parseRosterText(
        '20245001, 김지스트\n20245002, 나목련, G\n20245003\t도라지\t\tI\n20245004, 박바다, G, bada@gm.gist.ac.kr',
      ),
    ).toEqual([
      { studentId: '20245001', name: '김지스트' },
      { studentId: '20245002', name: '나목련', category: 'G' },
      { studentId: '20245003', name: '도라지', category: 'I' },
      { studentId: '20245004', name: '박바다', email: 'bada@gm.gist.ac.kr', category: 'G' },
    ]);
  });

  it('머리글에 거주현황이 있으면 호실배정표로 본다', () => {
    expect(looksLikeHousing('동\t호실\t인실\tG/I/S/T\t거주현황\t\t\t\t제한\nA동\tG315호')).toBe(
      true,
    );
    expect(looksLikeHousing('학번, 이름\n20245001, 김지스트')).toBe(false);
    expect(looksLikeHousing('20245001, 거주현황확인')).toBe(false);
  });

  it('받아들여지지 않은 행을 CSV 로 낸다', () => {
    expect(rejectedCsv([{ row: 214, message: '학번 형식이 "아니에요"' }])).toBe(
      '\uFEFF행,사유\r\n214,"학번 형식이 ""아니에요"""',
    );
  });

  it('학번 여러 개를 나눠 읽고 겹치는 것은 한 번만 남긴다', () => {
    expect(parseStudentIds(' 20255900, 20255901\n20255902 20255900 ')).toEqual([
      '20255900',
      '20255901',
      '20255902',
    ]);
    expect(parseStudentIds('  ')).toEqual([]);
  });
});
