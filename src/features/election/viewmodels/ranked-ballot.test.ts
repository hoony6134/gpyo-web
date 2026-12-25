import { describe, expect, it } from 'vitest';

import {
  emptyPick,
  pickAnnouncement,
  pickComplete,
  pickFirst,
  pickSecond,
  pickToRanking,
  rankingToPick,
  takenAsFirst,
} from './ranked-ballot';

const options = ['김하늘', '박바다', '이산들'];

describe('순위 고르기', () => {
  it('1순위와 2순위를 모두 정해야 다음으로 넘어갈 수 있다', () => {
    expect(pickComplete(emptyPick)).toBe(false);
    const first = pickFirst(emptyPick, 1);
    expect(first).toEqual({ first: 1, second: null });
    expect(pickComplete(first)).toBe(false);
    expect(pickToRanking(first)).toBeNull();
    const both = pickSecond(first, 2);
    expect(pickComplete(both)).toBe(true);
    expect(pickToRanking(both)).toEqual([1, 2]);
  });

  it('2순위를 비워 두는 것도 직접 골라야 하고, 그러면 1순위만 표에 담긴다', () => {
    const none = pickSecond(pickFirst(emptyPick, 0), 'none');
    expect(pickComplete(none)).toBe(true);
    expect(pickToRanking(none)).toEqual([0]);
  });

  it('같은 후보를 두 번 고를 수 없다', () => {
    const first = pickFirst(emptyPick, 1);
    expect(takenAsFirst(first, 1)).toBe(true);
    expect(takenAsFirst(first, 0)).toBe(false);
    expect(pickSecond(first, 1)).toEqual(first);
  });

  it('1순위를 고르기 전에는 2순위를 고를 수 없다', () => {
    expect(pickSecond(emptyPick, 2)).toEqual(emptyPick);
    expect(pickSecond(emptyPick, 'none')).toEqual(emptyPick);
  });

  it('2순위로 골라 둔 후보를 1순위로 올리면 2순위는 다시 골라야 한다', () => {
    const both = pickSecond(pickFirst(emptyPick, 0), 1);
    expect(pickFirst(both, 1)).toEqual({ first: 1, second: null });
    // 다른 후보로 1순위를 바꾸면 2순위는 그대로다
    expect(pickFirst(both, 2)).toEqual({ first: 2, second: 1 });
    // 비워 두기로 한 것도 그대로다
    expect(pickFirst(pickSecond(pickFirst(emptyPick, 0), 'none'), 2)).toEqual({
      first: 2,
      second: 'none',
    });
  });

  it('기권을 고르면 2순위는 없고, 빈 순위가 표에 담긴다', () => {
    const blank = pickFirst(pickSecond(pickFirst(emptyPick, 0), 1), 'blank');
    expect(blank).toEqual({ first: 'blank', second: null });
    expect(pickComplete(blank)).toBe(true);
    expect(pickToRanking(blank)).toEqual([]);
    expect(pickSecond(blank, 1)).toEqual(blank);
    // 기권에서 후보로 돌아오면 2순위를 새로 고른다
    expect(pickFirst(blank, 2)).toEqual({ first: 2, second: null });
  });

  it('확인 화면에서 되돌아오면 골라 둔 순위가 그대로 보인다', () => {
    expect(rankingToPick([1, 2], false)).toEqual({ first: 1, second: 2 });
    expect(rankingToPick([1], false)).toEqual({ first: 1, second: 'none' });
    expect(rankingToPick([], true)).toEqual({ first: 'blank', second: null });
    expect(rankingToPick([], false)).toEqual(emptyPick);
    expect(rankingToPick(null, true)).toEqual(emptyPick);
    expect(rankingToPick(undefined, true)).toEqual(emptyPick);
    expect(rankingToPick(1, true)).toEqual(emptyPick);
    for (const ranking of [[1, 2], [1], []])
      expect(pickToRanking(rankingToPick(ranking, true))).toEqual(ranking);
  });

  it('지금 고른 내용을 말로 알려 준다', () => {
    expect(pickAnnouncement(emptyPick, options)).toBe('아직 1순위를 고르지 않았어요.');
    const first = pickFirst(emptyPick, 0);
    expect(pickAnnouncement(first, options)).toBe('1순위는 김하늘이에요. 2순위를 골라 주세요.');
    expect(pickAnnouncement(pickSecond(first, 2), options)).toBe(
      '1순위는 김하늘, 2순위는 이산들이에요.',
    );
    expect(pickAnnouncement(pickSecond(first, 'none'), options)).toBe(
      '1순위는 김하늘, 2순위는 비워 뒀어요.',
    );
    expect(pickAnnouncement(pickSecond(first, 1), options)).toBe(
      '1순위는 김하늘, 2순위는 박바다예요.',
    );
    expect(pickAnnouncement(pickFirst(first, 'blank'), options)).toBe('기권을 골랐어요.');
  });
});
