import { describe, expect, it } from 'vitest';

import { materialsOf } from './election-view';

const policy = { kind: 'POLICY' as const, title: '정책자료집', url: 'https://example.org/p.pdf' };
const election = { contests: [{ title: '하우스장', options: ['김하늘', '박바다', '기권'] }] };
const contests = (first: unknown) => [
  {
    title: '하우스장',
    type: 'SINGLE',
    options: [
      { label: '김하늘', number: 1, materials: first },
      { label: '박바다', number: 2, materials: [] },
      { label: '기권', number: null },
    ],
  },
];
const of = (c: unknown, k: number, o: number) =>
  materialsOf({ election, contests: c } as Parameters<typeof materialsOf>[0], k, o);

describe('후보의 참고 자료', () => {
  it('선택지 순서대로 찾아 준다', () => {
    expect(of(contests([policy]), 0, 0)).toEqual([policy]);
    expect(of(contests([policy]), 0, 1)).toEqual([]);
    expect(of(contests([policy]), 0, 2)).toEqual([]);
    expect(of(contests([policy]), 1, 0)).toEqual([]);
  });

  it('서버가 주지 않으면 없는 것으로 본다', () => {
    expect(of(undefined, 0, 0)).toEqual([]);
    expect(of([], 0, 0)).toEqual([]);
  });

  it('https 링크가 아닌 것은 버린다', () => {
    expect(
      of(
        contests([{ ...policy, url: 'javascript:alert(1)' }, policy, { ...policy, kind: 'X' }]),
        0,
        0,
      ),
    ).toEqual([policy]);
    expect(of(contests('https://example.org'), 0, 0)).toEqual([]);
  });

  it('선택지 이름이 선거 정의와 다르면 붙이지 않는다', () => {
    const shifted = contests([policy]);
    shifted[0].options.reverse();
    expect(of(shifted, 0, 0)).toEqual([]);
    expect(of(shifted, 0, 2)).toEqual([]);
  });
});
