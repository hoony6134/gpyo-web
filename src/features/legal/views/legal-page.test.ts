import { describe, expect, test } from 'vitest';

import openSource from '../content/open-source.md?raw';
import privacy from '../content/privacy.md?raw';
import terms from '../content/terms.md?raw';
import { parse } from './legal-page';

describe('약관 문서', () => {
  test('표의 모든 줄은 머리줄과 칸 수가 같다', () => {
    for (const block of [...parse(terms), ...parse(privacy), ...parse(openSource)]) {
      if (block.kind !== 'table') continue;
      for (const row of block.rows) expect(row.length).toBe(block.head.length);
    }
  });

  test('읽지 못한 문법이 화면에 그대로 드러나지 않는다', () => {
    for (const block of [...parse(terms), ...parse(privacy), ...parse(openSource)]) {
      const texts =
        block.kind === 'table'
          ? block.rows.flat()
          : 'items' in block
            ? block.items.map((i) => i.text)
            : [block.text];
      for (const text of texts)
        expect(
          text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'),
        ).not.toMatch(/[*|#`]/);
    }
  });

  test('두 문서의 시행일과 연락처가 같다', () => {
    const first = (s: string, re: RegExp) => re.exec(s)?.[0];
    expect(first(terms, /시행일: .+/)).toBe(first(privacy, /시행일: .+/)!);
    expect(terms).toContain('gpyo-privacy@scian.xyz');
    expect(privacy).toContain('gpyo-privacy@scian.xyz');
  });
});
