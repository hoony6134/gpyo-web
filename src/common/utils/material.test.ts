import { describe, expect, it } from 'vitest';

import { isMaterial, materialText, parseMaterial, safeMaterials } from './material';

const policy = { kind: 'POLICY', title: '정책자료집', url: 'https://example.org/policy.pdf' };
const issue = (raw: unknown) => {
  const r = parseMaterial(raw);
  return isMaterial(r) ? null : r.field;
};

describe('참고 자료', () => {
  it('제목은 앞뒤 공백을 떼고, 주소는 해석한 모양으로 바꾼다', () => {
    expect(
      parseMaterial({ kind: 'OTHER', title: ' 공약 영상 ', url: ' https://Example.org/a%20b ' }),
    ).toEqual({ kind: 'OTHER', title: '공약 영상', url: 'https://example.org/a%20b' });
  });

  it('https 가 아닌 주소는 받지 않는다', () => {
    for (const url of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'java\tscript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://example.org/a.pdf',
      '//example.org/a.pdf',
      'example.org/a.pdf',
      '/a.pdf',
      'https:example.org',
      'https://',
      'https://user:pw@example.org/',
      'https://exa\nmple.org/',
      'https://example.org/a b',
      `https://example.org/${'a'.repeat(2000)}`,
      `https://example.org/${'가'.repeat(300)}`,
      '',
    ])
      expect(issue({ ...policy, url }), url).toBe('url');
  });

  it('제목과 종류를 확인한다', () => {
    expect(issue({ ...policy, title: ' ' })).toBe('title');
    expect(issue({ ...policy, title: '가'.repeat(81) })).toBe('title');
    expect(issue({ ...policy, title: '가'.repeat(80) })).toBeNull();
    expect(issue({ ...policy, kind: 'VIDEO' })).toBe('kind');
    expect(issue(null)).toBe('kind');
  });

  it('서버에서 온 목록에서 규칙에 맞는 것만 고른다', () => {
    expect(safeMaterials(undefined)).toEqual([]);
    expect(safeMaterials('https://example.org')).toEqual([]);
    expect(
      safeMaterials([policy, { ...policy, url: 'javascript:alert(1)' }, null, policy]),
    ).toEqual([policy, policy]);
    expect(safeMaterials(Array(12).fill(policy))).toHaveLength(10);
  });

  it('링크에는 종류와 제목을 적고, 둘이 같으면 한 번만 적는다', () => {
    expect(materialText({ kind: 'POLICY', title: '정책자료집', url: policy.url })).toBe(
      '정책자료집',
    );
    expect(materialText({ kind: 'POSTER', title: '김하늘 포스터', url: policy.url })).toBe(
      '포스터 · 김하늘 포스터',
    );
    expect(materialText({ kind: 'OTHER', title: '공약 영상', url: policy.url })).toBe(
      '기타 자료 · 공약 영상',
    );
  });
});
