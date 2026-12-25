import {
  type DealRecord,
  type KeygenJson,
  dkgAccept,
  dkgNew,
  electionPublicKey,
  trusteeKeygen,
} from 'gpyo-crypto';
import { describe, expect, it } from 'vitest';

import {
  CEREMONY_STEPS,
  type CeremonyPost,
  ceremonyProgress,
  ceremonyTurn,
  newCeremonySecret,
  secretMatchesCeremony,
} from './ceremony';
import { dealWithBadShare } from './dkg-forge.testing';

const ID = 'e-th';

/** 서버가 하는 일을 흉내 낸다: 올라온 기록을 dkgAccept 로만 받는다 */
function accept(kg: KeygenJson, index: number, post: CeremonyPost): KeygenJson {
  return post.kind === 'complaint'
    ? dkgAccept(ID, kg, { kind: 'complaint', record: post.record })
    : dkgAccept(ID, kg, { kind: post.kind, trustee: index, record: post.record } as Parameters<
        typeof dkgAccept
      >[2]);
}

/** 위원들이 차례로 화면을 한 번씩 연다. 올릴 것이 있는 위원은 올린다 */
function round(kg: KeygenJson, secrets: string[], who = secrets.map((_, i) => i)): KeygenJson {
  for (const i of who) {
    const turn = ceremonyTurn(ID, kg, i, secrets[i]);
    if (turn.kind === 'post') for (const p of turn.posts) kg = accept(kg, i, p);
  }
  return kg;
}

describe('문턱 방식의 키 절차를 화면이 읽는 법', () => {
  it('세 단계의 이름은 키 내기, 조각 나누기, 확인이다', () => {
    expect(CEREMONY_STEPS.map((s) => s.label)).toEqual(['키 내기', '조각 나누기', '확인']);
  });

  it('위원 3명 중 2명 방식: 단계마다 누가 아직인지 알려 주고, 끝나면 모두 같은 공개키를 본다', () => {
    const secrets = [newCeremonySecret(), newCeremonySecret(), newCeremonySecret()];
    let kg = dkgNew(2, 3, 'c-1');
    expect(ceremonyProgress(ID, null)).toEqual({ kind: 'none' });
    expect(ceremonyProgress(ID, kg)).toMatchObject({
      kind: 'running',
      step: 'key',
      waiting: [0, 1, 2],
    });

    // 0번과 2번만 키를 냈다: 1번을 기다린다
    kg = round(kg, secrets, [0, 2]);
    expect(ceremonyProgress(ID, kg)).toMatchObject({
      kind: 'running',
      step: 'key',
      waiting: [1],
      done: { key: [true, false, true] },
    });
    expect(ceremonyTurn(ID, kg, 0, secrets[0])).toEqual({
      kind: 'wait',
      step: 'key',
      waiting: [1],
    });
    expect(ceremonyTurn(ID, kg, 1, secrets[1])).toMatchObject({ kind: 'post', step: 'key' });

    kg = round(kg, secrets, [1]);
    expect(ceremonyProgress(ID, kg)).toMatchObject({ kind: 'running', step: 'deal' });
    // 같은 기록과 같은 비밀이면 화면을 다시 열어도 같은 것을 올리려 한다
    const a = ceremonyTurn(ID, kg, 0, secrets[0]);
    expect(ceremonyTurn(ID, kg, 0, secrets[0])).toEqual(a);
    expect(a).toMatchObject({ kind: 'post', step: 'deal' });

    kg = round(kg, secrets);
    expect(ceremonyProgress(ID, kg)).toMatchObject({ kind: 'running', step: 'confirm' });
    kg = round(kg, secrets, [0, 1]);
    expect(ceremonyTurn(ID, kg, 0, secrets[0])).toEqual({
      kind: 'wait',
      step: 'confirm',
      waiting: [2],
    });
    kg = round(kg, secrets, [2]);

    const progress = ceremonyProgress(ID, kg);
    expect(progress.kind).toBe('complete');
    const key = electionPublicKey({
      id: ID,
      contests: [{ options: ['찬성', '반대'] }],
      issuerKey: { n: '0', e: '0' },
      keygen: kg,
      allowRevote: false,
    });
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    for (const i of [0, 1, 2])
      expect(ceremonyTurn(ID, kg, i, secrets[i])).toEqual({ kind: 'done', publicKey: key });
    expect(progress).toMatchObject({ publicKey: key });

    // 기록의 키 순서가 뒤섞여 와도(Postgres jsonb) 같은 값을 본다
    const shuffled = JSON.parse(
      JSON.stringify(kg, (_k, v: unknown) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? 1 : -1)))
          : v,
      ),
    ) as KeygenJson;
    expect(ceremonyProgress(ID, shuffled)).toMatchObject({ kind: 'complete', publicKey: key });
  });

  it('내 자리에 다른 비밀로 만든 기록이 있으면 아무것도 올리지 않고 멈춘다', () => {
    const secrets = [newCeremonySecret(), newCeremonySecret(), newCeremonySecret()];
    const kg = round(dkgNew(2, 3, 'c-2'), secrets);
    const other = newCeremonySecret();
    const turn = ceremonyTurn(ID, kg, 1, other);
    expect(turn.kind).toBe('blocked');
    expect(turn).toMatchObject({ message: expect.stringContaining('2번 위원 자리') });
    expect(secretMatchesCeremony(ID, kg, 1, other)).toBe(false);
    expect(secretMatchesCeremony(ID, kg, 1, secrets[1])).toBe(true);
    expect(secretMatchesCeremony(ID, dkgNew(2, 3, 'c-2'), 1, other)).toBeNull();
  });

  it('틀린 조각을 받으면 확인 대신 불만을 올리게 하고, 올리면 절차가 무효가 된다', () => {
    const secrets = [newCeremonySecret(), newCeremonySecret(), newCeremonySecret()];
    let kg = round(dkgNew(2, 3, 'c-3'), secrets);
    // 0번이 2번에게만 틀린 조각을 보낸다
    const honest = ceremonyTurn(ID, kg, 0, secrets[0]);
    if (honest.kind !== 'post') throw new Error('분배할 차례가 아니다');
    const bad = dealWithBadShare(ID, kg, 0, 2, secrets[0], honest.posts[0].record as DealRecord);
    kg = accept(kg, 0, { kind: 'deal', record: bad });
    kg = round(kg, secrets, [1, 2]);

    expect(ceremonyTurn(ID, kg, 1, secrets[1])).toMatchObject({ kind: 'post', step: 'confirm' });
    const turn = ceremonyTurn(ID, kg, 2, secrets[2]);
    expect(turn).toMatchObject({ kind: 'complain', against: [0] });
    if (turn.kind !== 'complain') throw new Error('불만을 올릴 차례가 아니다');
    // round 는 불만을 올리지 않는다(화면에서도 위원이 직접 눌러야 한다)
    expect(round(kg, secrets, [2])).toEqual(kg);

    for (const p of turn.posts) kg = accept(kg, 2, p);
    expect(ceremonyProgress(ID, kg)).toEqual({
      kind: 'aborted',
      verdicts: [{ by: 2, against: 0, atFault: 0 }],
    });
    expect(ceremonyTurn(ID, kg, 1, secrets[1])).toMatchObject({ kind: 'aborted' });
  });

  it('스스로 맞지 않는 기록은 고장으로 알린다', () => {
    const kg = { ...dkgNew(2, 3, 'c-4'), n: 4 };
    expect(ceremonyProgress(ID, kg)).toMatchObject({ kind: 'broken' });
  });

  it('전원 방식의 비밀키를 넣어도 통신 키와 맞지 않아 쓸 수 없다', () => {
    const secrets = [newCeremonySecret(), newCeremonySecret()];
    const kg = round(dkgNew(2, 2, 'c-5'), secrets);
    expect(secretMatchesCeremony(ID, kg, 0, trusteeKeygen(ID, 0).x)).toBe(false);
  });
});
