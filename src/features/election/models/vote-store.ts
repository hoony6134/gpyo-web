import { type StoredReceipt, type VotingToken } from './types';

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const HEX = /^[0-9a-f]+$/;

/**
 * 투표권(토큰과 서명)과 검증 코드를 선거별로 이 기기의 localStorage 에 둔다.
 * 재시도와 표 수정에 쓴다. 무엇을 골랐는지, 가림 역원(inv)은 저장하지 않는다.
 */
export function createVoteStore(storage: KeyValueStore) {
  const read = <T>(key: string): T | null => {
    try {
      const raw = storage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  };
  const tokenKey = (id: string) => `gpyo.token.${id}`;
  const receiptKey = (id: string) => `gpyo.receipt.${id}`;
  return {
    getToken(id: string): VotingToken | null {
      const v = read<VotingToken>(tokenKey(id));
      return v && HEX.test(v.token ?? '') && HEX.test(v.signature ?? '') ? v : null;
    },
    setToken(id: string, value: VotingToken) {
      storage.setItem(tokenKey(id), JSON.stringify(value));
    },
    getReceipt(id: string): StoredReceipt | null {
      const v = read<StoredReceipt>(receiptKey(id));
      return v && HEX.test(v.receipt ?? '') ? v : null;
    },
    setReceipt(id: string, value: StoredReceipt) {
      storage.setItem(receiptKey(id), JSON.stringify(value));
    },
  };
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
