import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { downloadText } from '@/common/utils';
import { type ElectionInfo } from '@/features/election';
import {
  type CeremonyTurn,
  type KeygenView,
  ceremonyProgress,
  ceremonyTurn,
  keygenApi,
  newCeremonySecret,
  parseSecretFile,
  secretFileName,
  secretFileOf,
  secretMatchesCeremony,
  thresholdKeyId,
} from '@/features/trustee/models';

import { type KeyVault, type UnlockMethod } from './use-key-vault';

/** 한 번 누른 뒤 이어서 올릴 수 있는 기록의 수. 단계는 셋뿐이라 이보다 많이 돌 일은 없다 */
const MAX_TURNS = 4;

/**
 * 문턱 방식의 키 절차를 위원의 화면에서 이어 간다.
 *
 * 위원이 간직하는 것은 이 선거의 비밀 32바이트 하나다. 처음에 이 기기에서 만들어 보관소에 맡기고(되받아 풀어 본다),
 * 그 뒤로는 화면을 열 때마다 보관소에서 꺼내 기록과 함께 dkgStep 에 넣는다. 올릴 것이 나오면 올리고, 아니면 무엇을 기다리는지 보여 준다.
 * 비밀은 이 훅의 상태(메모리)에만 있고 서버로는 암호문만 간다. 서버가 알려 준 진행 상태는 쓰지 않고 기록에서 다시 계산한다.
 */
export function useCeremony(electionId: string, info: ElectionInfo | undefined, vault: KeyVault) {
  const qc = useQueryClient();
  const me = info?.me.trustee ?? null;
  const index = me?.index;
  const threshold = info?.keyMode?.mode === 'THRESHOLD';
  const draft = info?.status === 'DRAFT';
  const queryKey = useMemo(() => ['keygen', electionId], [electionId]);
  const query = useQuery({
    queryKey,
    queryFn: () => keygenApi.get(electionId),
    enabled: threshold && !!me && draft,
    // 다른 위원이 올리기를 기다리는 동안 새로 읽는다
    refetchInterval: 8_000,
  });
  const view = query.data;
  const keygen = view?.keygen ?? null;
  const progress = useMemo(() => ceremonyProgress(electionId, keygen), [electionId, keygen]);

  // 비밀은 메모리에만 둔다. 어느 선거의 것인지 함께 적어, 다른 선거의 화면에서는 쓰이지 않게 한다
  const [held, setHeld] = useState<{ electionId: string; value: string } | null>(null);
  const secret = held?.electionId === electionId ? held.value : null;
  const setSecret = useCallback((value: string) => setHeld({ electionId, value }), [electionId]);

  // 이 선거에 맡겨 둔 비밀: 등록된 것(통신 키를 올릴 때 알려 준 것)이 있으면 그것, 없으면 가장 나중에 맡긴 것
  const escrow = useMemo(() => {
    const mine = (vault.vault?.escrows ?? []).filter((e) => e.electionId === electionId);
    return (
      mine.find((e) => e.registered) ??
      [...mine].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).at(0) ??
      null
    );
  }, [vault.vault, electionId]);

  const turn: CeremonyTurn | null = useMemo(
    () =>
      secret && keygen && index !== undefined && progress.kind !== 'broken'
        ? ceremonyTurn(electionId, keygen, index, secret)
        : null,
    [secret, keygen, index, progress.kind, electionId],
  );

  /** 새로 읽은 기록으로 내 차례를 이어 간다. 불만은 allowComplaint 일 때만 올린다 */
  const advance = useCallback(
    async (s: string, allowComplaint: boolean) => {
      if (index === undefined) throw new Error('개표 위원이 아니에요.');
      const keyId = await thresholdKeyId(s);
      let latest: KeygenView = await qc.fetchQuery({
        queryKey,
        queryFn: () => keygenApi.get(electionId),
        staleTime: 0,
      });
      for (let n = 0; n < MAX_TURNS; n++) {
        const kg = latest.keygen;
        if (!kg) return;
        const t = ceremonyTurn(electionId, kg, index, s);
        if (t.kind !== 'post' && !(t.kind === 'complain' && allowComplaint)) return;
        for (const post of t.posts)
          latest = await keygenApi.post(electionId, {
            ceremony: kg.ceremony,
            kind: post.kind,
            record: post.record,
            ...(post.kind === 'key' ? { keyId } : {}),
          });
        qc.setQueryData(queryKey, latest);
      }
    },
    [index, qc, queryKey, electionId],
  );

  const { open, store, refresh } = vault;
  const settle = useCallback(
    () =>
      Promise.all([
        qc.invalidateQueries({ queryKey }),
        qc.invalidateQueries({ queryKey: ['election', electionId] }),
        qc.invalidateQueries({ queryKey: ['admin-status', electionId] }),
        refresh(),
      ]),
    [qc, queryKey, electionId, refresh],
  );

  /**
   * 비밀을 준비하고(없으면 만들어 맡기고, 있으면 보관소에서 꺼내고) 내 차례를 이어 간다.
   * 맡긴 것이 다시 열리는지 확인한 뒤에야 첫 기록을 올린다.
   */
  const run = useMutation({
    mutationFn: async (method: UnlockMethod | null) => {
      if (index === undefined) throw new Error('개표 위원이 아니에요.');
      let s = secret;
      if (!s) {
        if (escrow) {
          s = (await open(method, { electionId, index, h: escrow.h, kind: 'threshold' })).x;
        } else {
          if (keygen?.keys[index])
            throw new Error(
              `${index + 1}번 위원 자리에는 이미 기록이 올라와 있는데, 이 계정에 맡겨 둔 비밀이 없어요. 비밀 파일을 받아 두었다면 아래에서 맡기고, 없다면 관리자에게 키 절차를 다시 시작해 달라고 해 주세요.`,
            );
          s = newCeremonySecret();
          await store(method, {
            electionId,
            index,
            x: s,
            h: await thresholdKeyId(s),
            kind: 'threshold',
          });
        }
        setSecret(s);
      }
      await advance(s, false);
    },
    onSettled: settle,
  });

  /** 받은 조각이 틀렸다고 알린다. 올리면 이 절차는 무효가 된다 */
  const complain = useMutation({
    mutationFn: async () => {
      if (!secret) throw new Error('먼저 맡겨 둔 비밀을 열어 주세요.');
      await advance(secret, true);
    },
    onSettled: settle,
  });

  // 비밀이 메모리에 있는 동안에는, 새 기록이 와서 내 차례가 되면 묻지 않고 이어서 올린다.
  // 같은 차례에서 한 번 실패하면 다시 시도하지 않고 오류를 보여 준다(위원이 다시 누른다).
  const tried = useRef('');
  const { mutate: step, isPending: stepping } = run;
  useEffect(() => {
    if (!secret || !keygen || turn?.kind !== 'post' || stepping || complain.isPending) return;
    const key = `${keygen.ceremony}:${turn.step}`;
    if (tried.current === key) return;
    tried.current = key;
    step(null);
  }, [secret, keygen, turn, stepping, complain.isPending, step]);

  /** 권하지 않는 덤: 비밀을 파일로도 내려받는다 */
  const download = useCallback(async () => {
    if (!secret || index === undefined) return;
    const file = await secretFileOf(electionId, index, secret);
    downloadText(secretFileName(file), JSON.stringify(file, null, 2));
  }, [secret, index, electionId]);

  return {
    /** 문턱 방식이고 내가 위원일 때만 쓴다 */
    active: threshold && !!me,
    query,
    view,
    keygen,
    progress,
    turn,
    /** 비밀을 열어 둔 상태인지 */
    unlocked: secret !== null,
    /** 이 선거에 맡겨 둔 비밀 */
    escrow,
    run,
    complain,
    canDownload: secret !== null,
    download,
  };
}

export type Ceremony = ReturnType<typeof useCeremony>;

export { CEREMONY_STEPS, type CeremonyStepId, electionKeyHex } from '@/features/trustee/models';

/**
 * 파일로 보관하던 문턱 방식의 비밀을 보관소로 옮긴다. 모양은 useEscrowImport 와 같다.
 * 키 절차에 이미 내 통신 키가 올라와 있으면, 파일의 비밀이 그 키를 만든 비밀인지 먼저 맞춰 본다.
 */
export function useSecretImport(info: ElectionInfo | undefined, vault: KeyVault) {
  const [picked, setPicked] = useState<{ index: number; secret: string; keyId: string } | null>(
    null,
  );
  const { store } = vault;
  const electionId = info?.id;
  const pick = useMutation({
    mutationFn: async (file: File) => {
      const mine = info?.me.trustee;
      if (!info || !mine) throw new Error('선거 정보를 불러오지 못했어요.');
      const key = await parseSecretFile(await file.text(), {
        electionId: info.id,
        index: mine.index,
      });
      // 확정한 뒤에는 선거 정보 안의 기록과, 그 전에는 진행 중인 기록과 맞춰 본다
      const keygen = info.election?.keygen ?? (await keygenApi.get(info.id)).keygen;
      if (keygen && secretMatchesCeremony(info.id, keygen, mine.index, key.secret) === false)
        throw new Error('이 선거의 키 절차에 쓴 비밀이 아니에요. 다른 파일인지 확인해 주세요.');
      setPicked({ index: key.index, secret: key.secret, keyId: key.keyId });
    },
  });
  const save = useMutation({
    mutationFn: async (method: UnlockMethod | null) => {
      if (!picked || !electionId) throw new Error('비밀 파일을 먼저 골라 주세요.');
      await store(method, {
        electionId,
        index: picked.index,
        x: picked.secret,
        h: picked.keyId,
        kind: 'threshold',
      });
    },
    onSuccess: () => setPicked(null),
  });
  return { picked: !!picked, pick, save };
}
