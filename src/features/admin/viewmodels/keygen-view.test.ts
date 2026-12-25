import { describe, expect, it } from 'vitest';

import { type TrusteeStatus } from '@/features/admin/models';

import { decryptionProgress, keygenStepsDone } from './keygen-view';

const trustees = (submitted: boolean[]) =>
  submitted.map((decryptionSubmitted, index) => ({ index, decryptionSubmitted }) as TrusteeStatus);

describe('개표에 필요한 부분 복호화', () => {
  it('전원 방식은 위원 전원이 내야 한다', () => {
    const p = decryptionProgress({ trustees: trustees([true, true, false]) });
    expect(p).toEqual({ submitted: 2, required: 3, total: 3, threshold: false, ready: false });
    expect(decryptionProgress({ trustees: trustees([true, true, true]) }).ready).toBe(true);
    expect(decryptionProgress({ trustees: [] }).ready).toBe(false);
  });

  it('문턱 방식은 정한 수가 모이면 된다', () => {
    const keyMode = { mode: 'THRESHOLD' as const, threshold: 2, trustees: 3 };
    const of = (s: boolean[]) =>
      decryptionProgress({ trustees: trustees(s), decryptionsRequired: 2, keyMode });
    expect(of([true, false, false])).toEqual({
      submitted: 1,
      required: 2,
      total: 3,
      threshold: true,
      ready: false,
    });
    expect(of([true, false, true]).ready).toBe(true);
  });
});

describe('키 절차에서 위원이 마친 단계 수', () => {
  it('세 단계 가운데 올린 것을 센다', () => {
    const status = {
      keygen: {
        ceremony: 'c',
        stage: 'deals' as const,
        waiting: [1],
        verdicts: [],
        submitted: {
          keys: [true, true, true],
          deals: [true, false, true],
          confirms: [false, false, false],
        },
        startedAt: null,
      },
    };
    expect([0, 1, 2].map((i) => keygenStepsDone(status, i))).toEqual([2, 1, 2]);
    expect(keygenStepsDone({ keygen: null }, 0)).toBe(0);
    expect(keygenStepsDone({}, 0)).toBe(0);
  });
});
