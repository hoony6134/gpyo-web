import { describe, expect, it } from 'vitest';

import {
  loadKnownGroups,
  parseRosterText,
  rejectedCsv,
  rememberGroup,
  rememberVersion,
} from './roster';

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
    expect(rejectedCsv([{ row: 214, reason: '학번 형식이 "아니에요"' }])).toBe(
      '\uFEFF행,사유\r\n214,"학번 형식이 ""아니에요"""',
    );
  });

  it('이 기기에서 만든 명단과 버전을 기억한다', () => {
    const map = new Map<string, string>();
    const store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
    rememberGroup(store, { id: 'g1', orgId: 'org', name: '2026-2 하우스 거주자' });
    rememberVersion(store, 'g1', {
      id: 'gv1',
      version: 1,
      memberCount: 3,
      summary: null,
      contentHash: 'ab',
      rejected: [],
    });
    expect(loadKnownGroups(store)).toEqual([
      {
        id: 'g1',
        orgId: 'org',
        name: '2026-2 하우스 거주자',
        versions: [{ id: 'gv1', version: 1, memberCount: 3, summary: null, contentHash: 'ab' }],
      },
    ]);
  });
});
