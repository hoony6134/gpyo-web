import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/features/auth';
import {
  type KeyKind,
  type NewPasskey,
  PHRASE_WORDS,
  PasskeyError,
  type UnlockMethod,
  type Unlocked,
  type VaultDeps,
  type VaultInfo,
  browserPasskeys,
  createAccountPasskey,
  encodePhrase,
  initVault,
  isPhraseWord,
  newPhraseEntropy,
  openKey,
  pickPhrasePositions,
  replacePasskey,
  replacePhrase,
  splitPhrase,
  storeKey,
  unlock,
  vaultApi,
} from '@/features/trustee/models';

export type { UnlockMethod };

/** 지금 화면에서 잠금을 어떻게 풀 수 있는지. 화면이 고를 버튼을 정한다. */
export type UnlockNeed = {
  /** 이미 풀려 있어서 다시 묻지 않아도 된다 */
  ready: boolean;
  passkey: boolean;
  phrase: boolean;
};

/**
 * 내 키 보관소. 계정마다 하나이고, 패스키 하나와 복구 문구 하나로 잠근다.
 * 잠금을 푼 값(패스키의 PRF 출력, 복구 문구의 키)은 이 훅의 ref 에만 있고 화면을 떠나면 버린다.
 * 저장소(localStorage·sessionStorage·IndexedDB)와 로그에는 아무것도 남기지 않는다.
 */
export function useKeyVault() {
  const session = useSession();
  const qc = useQueryClient();
  const userId = session?.user.id;
  const queryKey = useMemo(() => ['key-vault', userId], [userId]);
  const query = useQuery({ queryKey, queryFn: vaultApi.get, enabled: !!userId, staleTime: 30_000 });

  const unlocked = useRef<Unlocked | null>(null);
  const [via, setVia] = useState<Unlocked['via'] | null>(null);
  const remember = useCallback((u: Unlocked | null) => {
    unlocked.current = u;
    setVia(u?.via ?? null);
  }, []);
  useEffect(() => () => void (unlocked.current = null), []);

  const deps = useMemo<VaultDeps | null>(
    () =>
      session
        ? {
            api: vaultApi,
            passkeys: browserPasskeys,
            rpId: globalThis.location.hostname,
            user: session.user,
          }
        : null,
    [session],
  );

  const current = useCallback(async (): Promise<{ d: VaultDeps; v: VaultInfo }> => {
    if (!deps) throw new Error('로그인이 필요해요.');
    // 다른 탭이나 다른 기기에서 바뀌었을 수 있으므로 일을 시작할 때 새로 읽는다
    const v = await qc.fetchQuery({ queryKey, queryFn: vaultApi.get, staleTime: 0 });
    return { d: deps, v };
  }, [deps, qc, queryKey]);
  const setVault = useCallback((v: VaultInfo) => qc.setQueryData(queryKey, v), [qc, queryKey]);
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey }), [qc, queryKey]);

  /** 잠금을 푼다. 이미 풀려 있고 그걸로 충분하면 다시 묻지 않는다. */
  const ensure = useCallback(
    async (d: VaultDeps, v: VaultInfo, m: UnlockMethod | null, needPasskey: boolean) => {
      const have = unlocked.current;
      if (have && (!needPasskey || !v.passkey || have.via === 'passkey')) return have;
      if (!m) throw new Error('패스키나 복구 문구로 확인해 주세요.');
      const u = await unlock(d, v, m);
      remember(u);
      return u;
    },
    [remember],
  );

  const vault = query.data;
  const need = useCallback(
    (o: { needPasskey?: boolean } = {}): UnlockNeed => {
      const hasPasskey = !!vault?.passkey;
      const mustPasskey = !!o.needPasskey && hasPasskey;
      return {
        ready: via !== null && (!mustPasskey || via === 'passkey'),
        passkey: hasPasskey,
        phrase: !mustPasskey,
      };
    },
    [vault, via],
  );

  return useMemo(
    () => ({
      query,
      vault,
      /** 잠금을 푼 수단. 비밀값은 내주지 않는다 */
      unlockedVia: via,
      need,
      refresh,
      /** 보관소를 비우고 처음부터 다시 만들게 한다. 확정된 선거의 키가 있으면 서버가 거부한다 */
      async reset() {
        const done = await vaultApi.reset();
        remember(null);
        setVault(done);
        await qc.invalidateQueries({ queryKey: ['election'] });
        await qc.invalidateQueries({ queryKey: ['trustee'] });
      },
      /** 처음 준비. passkey 가 null 이면 복구 문구만 등록한다 */
      async init(entropy: Uint8Array, o: { skipPasskey: boolean }) {
        const { d, v } = await current();
        let passkey: NewPasskey | null = null;
        if (!o.skipPasskey) passkey = await createAccountPasskey(d, v);
        const done = await initVault(d, v, { passkey, entropy });
        remember(done.unlocked);
        setVault(done.vault);
        return { passkey: passkey !== null };
      },
      /** 새 키를 맡기고 되받아 풀어 본다 */
      async store(
        m: UnlockMethod | null,
        key: { electionId: string; index: number; x: string; h: string; kind?: KeyKind },
      ) {
        const { d, v } = await current();
        const u = await ensure(d, v, m, true);
        try {
          await storeKey(d, v, u, key);
        } finally {
          await refresh();
        }
      },
      /** 맡겨 둔 키를 실제로 풀어 공개키와 맞춰 본다 */
      async open(
        m: UnlockMethod | null,
        target: { electionId: string; index: number; h: string; kind?: KeyKind },
        o: { fresh?: boolean } = {},
      ) {
        const { d, v } = await current();
        // 보관 확인은 지금 가진 수단으로 정말 열리는지 보는 일이므로, 풀어 둔 값을 쓰지 않고 새로 확인한다
        if (o.fresh) remember(null);
        const u = await ensure(d, v, m, false);
        try {
          return { x: await openKey(d, u, target), via: u.via };
        } finally {
          await refresh();
        }
      },
      /** 패스키를 바꾸거나 더한다. PRF 를 쓸 수 없는 기기면 false */
      async changePasskey(m: UnlockMethod | null) {
        const { d, v } = await current();
        const u = await ensure(d, v, m, false);
        const done = await replacePasskey(d, v, u);
        if (!done) return false;
        remember(done.unlocked);
        setVault(done.vault);
        return true;
      },
      async changePhrase(m: UnlockMethod | null, entropy: Uint8Array) {
        const { d, v } = await current();
        const u = await ensure(d, v, m, true);
        const done = await replacePhrase(d, v, u, entropy);
        remember(done.unlocked);
        setVault(done.vault);
      },
    }),
    [query, vault, via, need, refresh, current, ensure, remember, setVault, qc],
  );
}

export type KeyVault = ReturnType<typeof useKeyVault>;

type Draft = {
  entropy: Uint8Array;
  words: string[];
  positions: number[];
  step: 'write' | 'confirm';
};
const same = (a: string, b: string) => a.trim().normalize('NFC') === b;

/**
 * 복구 문구를 새로 만들어 보여 주고, 몇 낱말을 다시 받아 적어 둔 것을 확인한다.
 * 처음 준비할 때와 문구를 바꿀 때 같이 쓴다. 문구는 이 훅의 상태(메모리)에만 있고, 끝나면 버린다.
 */
export function usePhraseDraft(
  apply: (entropy: Uint8Array, o: { skipPasskey: boolean }) => Promise<void>,
) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [wrong, setWrong] = useState<number[]>([]);
  const finish = useMutation({
    mutationFn: async (o: { inputs: string[]; skipPasskey?: boolean }) => {
      if (!draft) throw new Error('복구 문구를 먼저 만들어 주세요.');
      const bad = draft.positions.filter((p, i) => !same(o.inputs[i] ?? '', draft.words[p]));
      setWrong(bad);
      if (bad.length)
        throw new Error(
          `${bad.map((p) => p + 1).join(', ')}번째 낱말이 달라요. 보관한 문구를 다시 봐 주세요.`,
        );
      await apply(draft.entropy, { skipPasskey: !!o.skipPasskey });
    },
    onSuccess: () => setDraft(null),
  });
  const { reset } = finish;
  const start = useCallback(async () => {
    const entropy = newPhraseEntropy();
    reset();
    setWrong([]);
    setDraft({
      entropy,
      words: await encodePhrase(entropy),
      positions: pickPhrasePositions(4),
      step: 'write',
    });
  }, [reset]);
  return {
    words: draft?.words ?? null,
    positions: draft?.positions ?? [],
    step: draft?.step ?? null,
    wrong,
    start,
    written: () => setDraft((d) => d && { ...d, step: 'confirm' }),
    back: () => setDraft((d) => d && { ...d, step: 'write' }),
    cancel: () => {
      reset();
      setDraft(null);
    },
    finish,
    /** 패스키 확인을 취소했을 때, 패스키 없이 계속할지 물을 수 있다 */
    passkeyCancelled: finish.error instanceof PasskeyError && finish.error.reason === 'CANCELLED',
  };
}

/** 치고 있는 복구 문구의 상태: 낱말 수와, 목록에 없는 낱말의 자리(1부터). */
export function inspectPhrase(text: string) {
  const words = splitPhrase(text);
  return {
    count: words.length,
    total: PHRASE_WORDS,
    unknown: words.flatMap((w, i) => (isPhraseWord(w) ? [] : [i + 1])),
    complete: words.length === PHRASE_WORDS && words.every(isPhraseWord),
  };
}
