import { describe, expect, it } from 'vitest';

import { createVoteStore, memoryStorage } from './vote-store';

const token = { token: 'aa'.repeat(32), signature: 'bb'.repeat(256) };
const receipt = { receipt: 'cc'.repeat(32), revision: 0, chainHash: 'dd'.repeat(32) };

describe('투표권과 검증 코드의 저장', () => {
  it('사용자와 선거마다 따로 둔다: 같은 기기의 다른 사용자에게는 보이지 않는다', () => {
    const device = memoryStorage();
    let user: string | null = 'user-a';
    const store = createVoteStore(device, () => user);
    store.setToken('e1', token);
    store.setReceipt('e1', receipt);

    user = 'user-b';
    expect(store.getToken('e1')).toBeNull();
    expect(store.getReceipt('e1')).toBeNull();
    expect(store.unspent()).toEqual([]);

    user = 'user-a';
    expect(store.getToken('e1')).toEqual(token);
    expect(store.getReceipt('e1')).toEqual(receipt);
  });

  it('로그인한 사용자를 모르면 읽지도 쓰지도 않는다', () => {
    const device = memoryStorage();
    createVoteStore(device, () => 'user-a').setToken('e1', token);
    for (const store of [createVoteStore(device), createVoteStore(device, () => null)]) {
      expect(store.hasOwner()).toBe(false);
      expect(store.getToken('e1')).toBeNull();
      expect(() => store.setToken('e1', token)).toThrow();
      expect(() => store.setReceipt('e1', receipt)).toThrow();
      expect(store.adoptLegacy.bind(store, 'e1', () => true)).toThrow();
    }
  });

  it('id 에 점이 들어 있어도 다른 사용자·선거의 키와 겹치지 않는다', () => {
    const device = memoryStorage();
    createVoteStore(device, () => 'a.b').setToken('c', token);
    expect(createVoteStore(device, () => 'a').getToken('b.c')).toBeNull();
    expect(createVoteStore(device, () => 'a.b').getToken('c')).toEqual(token);
  });

  it('사용자를 구분하지 않던 옛 키는 읽지 않는다. 옮겨 달라고 할 때만, 받아들일 때만 옮긴다', () => {
    const device = memoryStorage();
    device.setItem('gpyo.token.e1', JSON.stringify(token));
    device.setItem('gpyo.receipt.e1', JSON.stringify(receipt));
    const store = createVoteStore(device, () => 'user-a');
    expect(store.getToken('e1')).toBeNull();
    expect(store.getReceipt('e1')).toBeNull();

    expect(store.adoptLegacy('e1', () => false)).toBeNull();
    expect(device.getItem('gpyo.token.e1')).not.toBeNull();

    expect(store.adoptLegacy('e1', (t) => t.token === token.token)).toEqual(token);
    expect(store.getToken('e1')).toEqual(token);
    expect(store.getReceipt('e1')).toEqual(receipt);
    expect(device.getItem('gpyo.token.e1')).toBeNull();
    expect(device.getItem('gpyo.receipt.e1')).toBeNull();
  });

  it('로그아웃하면 이 사용자의 것을 지운다. 아직 내지 않은 투표권만 남길 수 있다', () => {
    const device = memoryStorage();
    let user = 'user-a';
    const store = createVoteStore(device, () => user);
    store.setToken('used', token);
    store.setReceipt('used', receipt);
    store.setToken('unspent', token);
    user = 'user-b';
    store.setToken('used', token);
    user = 'user-a';
    expect(store.unspent()).toEqual(['unspent']);

    store.clear({ keepUnspent: true });
    expect(store.getToken('used')).toBeNull();
    expect(store.getReceipt('used')).toBeNull();
    expect(store.getToken('unspent')).toEqual(token);

    store.clear();
    expect(store.getToken('unspent')).toBeNull();
    expect(device.getItem('gpyo.v2.index.user-a')).toBeNull();

    // 다른 사용자의 것은 건드리지 않는다
    user = 'user-b';
    expect(store.getToken('used')).toEqual(token);
  });

  it('더 쓸 일이 없는 투표권만 지우고 검증 코드는 남긴다', () => {
    const store = createVoteStore(memoryStorage(), () => 'user-a');
    store.setToken('e1', token);
    store.setReceipt('e1', receipt);
    expect(store.dropToken('e1')).toBe(true);
    expect(store.dropToken('e1')).toBe(false);
    expect(store.getToken('e1')).toBeNull();
    expect(store.getReceipt('e1')).toEqual(receipt);
  });
});
