import { describe, expect, it } from 'vitest';

import { parseRosterText, parseStudentIds, rejectedCsv } from './roster';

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
