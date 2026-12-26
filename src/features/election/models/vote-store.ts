import { type StoredReceipt, type VotingToken } from './types';

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const HEX = /^[0-9a-f]+$/;
/** 키의 한 마디. 마디를 나누는 점이 값 안에 들어가지 않게 한다. */
const part = (s: string) => encodeURIComponent(s).replace(/\./g, '%2E');

/**
 * 투표권(토큰과 서명)과 검증 코드를 "사용자와 선거"마다 이 기기의 localStorage 에 둔다.
 * 재시도와 표 수정에 쓴다. 무엇을 골랐는지, 가림 역원(inv)은 저장하지 않는다.
 *
 * owner 는 지금 로그인한 사용자의 id 를 돌려준다. 같은 기기를 여럿이 써도 남의 투표권이나 검증 코드를
 * 읽지 않도록 키에 사용자 id 를 넣는다. 로그인한 사용자를 모르면 아무것도 읽지 않고 저장하지도 않는다.
 * 사용자를 구분하지 않던 옛 키(gpyo.token.<선거>)는 adoptLegacy 로만, 서버가 "이 사용자는 이미 받았다"고
 * 답했을 때만 옮겨 쓴다.
 */
export function createVoteStore(storage: KeyValueStore, owner?: () => string | null | undefined) {
  const read = <T>(key: string): T | null => {
    try {
      const raw = storage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  };
  const me = (): string | null => owner?.() || null;
  const need = (): string => {
    const user = me();
    if (!user) throw new Error('로그인한 사용자를 확인하지 못했어요. 다시 로그인해 주세요.');
    return user;
  };
  const tokenKey = (user: string, id: string) => `gpyo.v2.token.${part(user)}.${part(id)}`;
  const receiptKey = (user: string, id: string) => `gpyo.v2.receipt.${part(user)}.${part(id)}`;
  // 이 사용자의 것이 남아 있는 선거 id 목록. 로그아웃할 때 지울 것을 찾는 데만 쓴다.
  const indexKey = (user: string) => `gpyo.v2.index.${part(user)}`;
  const legacyTokenKey = (id: string) => `gpyo.token.${id}`;
  const legacyReceiptKey = (id: string) => `gpyo.receipt.${id}`;

  const asToken = (v: VotingToken | null): VotingToken | null =>
    v && HEX.test(v.token ?? '') && HEX.test(v.signature ?? '')
      ? { token: v.token, signature: v.signature }
      : null;
  const asReceipt = (v: StoredReceipt | null): StoredReceipt | null =>
    v && HEX.test(v.receipt ?? '') ? v : null;

  const index = (user: string): string[] => {
    const v = read<unknown>(indexKey(user));
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];
  };
  const remember = (user: string, id: string) => {
    const ids = index(user);
    if (!ids.includes(id)) storage.setItem(indexKey(user), JSON.stringify([...ids, id]));
  };
  const forgetIfEmpty = (user: string, id: string) => {
    if (storage.getItem(tokenKey(user, id)) || storage.getItem(receiptKey(user, id))) return;
    const ids = index(user).filter((e) => e !== id);
    if (ids.length) storage.setItem(indexKey(user), JSON.stringify(ids));
    else storage.removeItem(indexKey(user));
  };

  const store = {
    /** 로그인한 사용자를 아는지. 모르면 투표권을 받기 전에 멈춘다. */
    hasOwner: (): boolean => me() !== null,
    getToken(id: string): VotingToken | null {
      const user = me();
      return user ? asToken(read<VotingToken>(tokenKey(user, id))) : null;
    },
    setToken(id: string, value: VotingToken) {
      const user = need();
      // 투표권부터 쓴다. 목록을 쓰다 실패해도 투표권은 남는다.
      storage.setItem(tokenKey(user, id), JSON.stringify(value));
      remember(user, id);
    },
    /** 더 쓸 일이 없는 투표권을 지운다. 지운 것이 있으면 true */
    dropToken(id: string): boolean {
      const user = me();
      if (!user || !storage.getItem(tokenKey(user, id))) return false;
      storage.removeItem(tokenKey(user, id));
      forgetIfEmpty(user, id);
      return true;
    },
    getReceipt(id: string): StoredReceipt | null {
      const user = me();
      return user ? asReceipt(read<StoredReceipt>(receiptKey(user, id))) : null;
    },
    setReceipt(id: string, value: StoredReceipt) {
      const user = need();
      storage.setItem(receiptKey(user, id), JSON.stringify(value));
      remember(user, id);
    },
    /**
     * 사용자를 구분하지 않던 옛 키의 투표권(과 검증 코드)을 지금 사용자의 것으로 옮긴다.
     * 누구의 것인지 적혀 있지 않으므로, 부르는 쪽은 서버가 "이 사용자는 이미 투표권을 받았다"고 답했을 때만 부른다.
     * accept 는 그 투표권이 이 선거의 발급 키로 서명된 것인지 확인한다. 옮기고 나면 옛 키는 지운다.
     */
    adoptLegacy(id: string, accept: (token: VotingToken) => boolean): VotingToken | null {
      const user = need();
      const token = asToken(read<VotingToken>(legacyTokenKey(id)));
      if (!token || !accept(token)) return null;
      store.setToken(id, token);
      const receipt = asReceipt(read<StoredReceipt>(legacyReceiptKey(id)));
      if (receipt && !store.getReceipt(id)) {
        storage.setItem(receiptKey(user, id), JSON.stringify(receipt));
      }
      storage.removeItem(legacyTokenKey(id));
      storage.removeItem(legacyReceiptKey(id));
      return token;
    },
    /** 옛 키에 남은 투표권을 지운다(투표가 끝난 선거). */
    dropLegacyToken(id: string) {
      storage.removeItem(legacyTokenKey(id));
    },
    /** 받아 두고 아직 표를 내지 않은 투표권이 있는 선거들 */
    unspent(): string[] {
      const user = me();
      if (!user) return [];
      return index(user).filter((id) => store.getToken(id) && !store.getReceipt(id));
    },
    /**
     * 로그아웃할 때: 이 사용자의 투표권과 검증 코드를 이 기기에서 지운다.
     * keepUnspent 면 아직 표를 내지 않은 투표권만 남긴다(지우면 다시 받을 수 없어 투표할 수 없게 된다).
     */
    clear(opts: { keepUnspent?: boolean } = {}) {
      const user = me();
      if (!user) return;
      const kept: string[] = [];
      for (const id of index(user)) {
        if (opts.keepUnspent && store.getToken(id) && !store.getReceipt(id)) {
          kept.push(id);
          continue;
        }
        storage.removeItem(tokenKey(user, id));
        storage.removeItem(receiptKey(user, id));
      }
      if (kept.length) storage.setItem(indexKey(user), JSON.stringify(kept));
      else storage.removeItem(indexKey(user));
    },
  };
  return store;
}

export type VoteStore = ReturnType<typeof createVoteStore>;

/** localStorage 를 쓸 수 없는 환경(시험, 사생활 보호 모드)에서 쓰는 메모리 저장소 */
export function memoryStorage(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}
