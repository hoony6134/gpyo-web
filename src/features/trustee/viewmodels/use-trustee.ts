import { useCallback, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { env, isHttpError } from '@/common/lib';
import { downloadText } from '@/common/utils';
import { useSubmitTrusteeKey } from '@/features/admin';
import {
  type ElectionInfo,
  type ElectionJson,
  box,
  fetchBoard,
  resolveBoxUrl,
  runBoardJobAsync,
} from '@/features/election';
import {
  type KeyKind,
  type TrusteeKeyFile,
  type TrusteePublic,
  electionKeyHex,
  generateTrusteeKey,
  keyFileName,
  parseKeyFile,
  parseSecretFile,
  secretMatchesCeremony,
  thresholdKeyId,
} from '@/features/trustee/models';

import { type KeyVault, type UnlockMethod } from './use-key-vault';

/**
 * 키 만들기 → 보관소에 맡기고 되받아 풀어 보기 → 공개키 제출.
 * 비밀키는 이 훅의 상태(메모리)에만 있다. 서버로 가는 것은 암호문과 { h, pok } 뿐이다.
 * 맡긴 것이 실제로 풀리는지 확인한 뒤에야 공개키를 낸다.
 */
export function useTrusteeKeygen(electionId: string, index: number | undefined, vault: KeyVault) {
  const [key, setKey] = useState<{ file: TrusteeKeyFile; pub: TrusteePublic } | null>(null);
  const [stored, setStored] = useState(false);
  const submit = useSubmitTrusteeKey(electionId);
  const { mutateAsync } = submit;
  const { store, refresh } = vault;

  const run = useMutation({
    mutationFn: async (method: UnlockMethod | null) => {
      if (index === undefined) throw new Error('개표 위원이 아니에요.');
      // 맡기기까지 끝났는데 제출만 실패했다면 같은 키로 제출만 다시 한다
      let k = stored ? key : null;
      if (!k) {
        k = generateTrusteeKey(electionId, index);
        setKey(k);
        setStored(false);
        await store(method, { electionId, index, x: k.file.x, h: k.file.h });
        setStored(true);
      }
      await mutateAsync(k.pub);
      // 공개키가 등록됐으니 보관분의 상태("등록된 키의 것")를 새로 읽는다
      await refresh();
    },
  });

  /** 권하지 않는 덤: 비밀키를 파일로도 내려받는다 */
  const download = useCallback(() => {
    if (key) downloadText(keyFileName(key.file), JSON.stringify(key.file, null, 2));
  }, [key]);

  return { run, stored, canDownload: !!key && run.isSuccess, download };
}

/** 보관 확인: 맡겨 둔 키를 실제로 풀어 등록된 공개키(문턱 방식이면 비밀의 식별값)와 맞춰 본다. 풀린 값은 바로 버린다. */
export function useEscrowCheck(
  vault: KeyVault,
  target: { electionId: string; index: number; h: string; kind?: KeyKind } | null,
) {
  const { open } = vault;
  return useMutation({
    mutationFn: async (method: UnlockMethod | null) => {
      if (!target) throw new Error('맡겨 둔 키가 없어요.');
      return (await open(method, target, { fresh: true })).via;
    },
  });
}

/** 파일로 보관하던 비밀키를 보관소로 옮긴다. */
export function useEscrowImport(info: ElectionInfo | undefined, vault: KeyVault) {
  const [picked, setPicked] = useState<TrusteeKeyFile | null>(null);
  const { store } = vault;
  const pick = useMutation({
    mutationFn: async (file: File) => {
      const election = info?.election;
      const mine = info?.me.trustee;
      if (!election || !mine) throw new Error('선거 정보를 불러오지 못했어요.');
      const key = parseKeyFile(await file.text(), {
        electionId: election.id,
        trustees: election.trustees ?? [],
      });
      if (key.index !== mine.index)
        throw new Error(
          `${key.index + 1}번 위원의 비밀키 파일이에요. 나는 ${mine.index + 1}번 위원이에요.`,
        );
      setPicked(key);
    },
  });
  const save = useMutation({
    mutationFn: async (method: UnlockMethod | null) => {
      if (!picked) throw new Error('비밀키 파일을 먼저 골라 주세요.');
      await store(method, {
        electionId: picked.electionId,
        index: picked.index,
        x: picked.x,
        h: picked.h,
      });
    },
    onSuccess: () => setPicked(null),
  });
  return { picked: !!picked, pick, save };
}

/** 패스키를 바꾸거나(없던 계정에는) 더한다. 결과가 false 면 이 기기에서는 패스키로 키를 보관할 수 없다. */
export function usePasskeyChange(vault: KeyVault) {
  const { changePasskey } = vault;
  return useMutation({ mutationFn: (method: UnlockMethod | null) => changePasskey(method) });
}

export type DecryptSource =
  { kind: 'file'; file: File } | { kind: 'vault'; method: UnlockMethod | null };

/**
 * 부분 복호화를 누가 냈는지는 투표함만 안다. 투표함의 공개 정보에서 읽는다(인증 없이).
 * 확정 전에는 투표함에 선거가 없으므로 묻지 않는다.
 */
export function useDecryptionStatus(info: ElectionInfo | undefined) {
  const registered = !!info && info.status !== 'DRAFT';
  return useQuery({
    queryKey: ['box-election', info?.id],
    queryFn: async () =>
      (await box.election(resolveBoxUrl(info!.boxUrl, env.boxBaseUrl), info!.id)).decryptions,
    enabled: registered && !!info.me.trustee,
    retry: (count, e) => !(isHttpError(e) && e.status < 500) && count < 2,
    refetchInterval: 60_000,
  });
}

/**
 * 문턱 방식: 부분 복호화에 쓸 비밀을 꺼낸다. 어디서 꺼내든, 확정된 키 절차의 기록에서 내 자리의 통신 키를 만든 비밀인지 확인한다.
 */
async function readSecret(
  source: DecryptSource,
  election: ElectionJson & { keygen: NonNullable<ElectionJson['keygen']> },
  mine: { index: number; escrowKeyId?: string },
  open: KeyVault['open'],
): Promise<{ index: number; x: string }> {
  const { index } = mine;
  let x: string;
  if (source.kind === 'vault') {
    if (!mine.escrowKeyId) throw new Error('이 선거에 맡겨 둔 비밀이 없어요.');
    x = (
      await open(source.method, {
        electionId: election.id,
        index,
        h: mine.escrowKeyId,
        kind: 'threshold',
      })
    ).x;
  } else {
    const file = await parseSecretFile(await source.file.text(), {
      electionId: election.id,
      index,
    });
    if (mine.escrowKeyId && (await thresholdKeyId(file.secret)) !== mine.escrowKeyId)
      throw new Error('키 절차에 쓴 비밀과 다른 파일이에요.');
    x = file.secret;
  }
  if (secretMatchesCeremony(election.id, election.keygen, index, x) !== true)
    throw new Error('이 선거의 키 절차에 쓴 비밀이 아니에요. 복호화하지 않았어요.');
  return { index, x };
}

/** 부분 복호화에 쓸 비밀키를 꺼낸다. 어디서 꺼내든 등록된 공개키의 키인지 확인한다. */
async function readKey(
  source: DecryptSource,
  election: { id: string; trustees: { h: string }[] },
  index: number,
  open: KeyVault['open'],
): Promise<{ index: number; x: string }> {
  if (source.kind === 'vault') {
    const h = election.trustees[index]?.h;
    if (!h) throw new Error('이 선거에 내 공개키가 등록되어 있지 않아요.');
    const { x } = await open(source.method, { electionId: election.id, index, h });
    return { index, x };
  }
  const key = parseKeyFile(await source.file.text(), {
    electionId: election.id,
    trustees: election.trustees,
  });
  if (key.index !== index)
    throw new Error(`${key.index + 1}번 위원의 비밀키 파일이에요. 나는 ${index + 1}번 위원이에요.`);
  return key;
}

/**
 * 마감 후: 보관소에서(또는 예전처럼 파일에서) 비밀키를 꺼내고, 게시판을 내려받아 검증하면서 내 몫을 계산해 투표함에 낸다.
 * 비밀키는 워커로만 넘어가고 네트워크로는 나가지 않는다.
 */
export function useTrusteeDecrypt(info: ElectionInfo | undefined, vault: KeyVault) {
  const qc = useQueryClient();
  const { open } = vault;
  return useMutation({
    mutationFn: async (source: DecryptSource) => {
      const election = info?.election;
      const mine = info?.me.trustee;
      if (!info || !election || !mine) throw new Error('선거 정보를 불러오지 못했어요.');
      const keygen = election.keygen;
      // 문턱 방식에서는 공고된 게시판의 끝(기록 수와 마지막 체인 해시)을 꼭 넘긴다. 받은 게시판이 그것과 다르면 계산하지 않는다.
      const expected = keygen ? info.closing : undefined;
      if (keygen && !expected)
        throw new Error(
          '마감 공고를 아직 받지 못했어요. 잠시 뒤에 다시 해 주세요. 공고 없이는 복호화하지 않아요.',
        );
      const key = keygen
        ? await readSecret(source, { ...election, keygen }, mine, open)
        : await readKey(
            source,
            { id: election.id, trustees: election.trustees ?? [] },
            mine.index,
            open,
          );
      const board = await fetchBoard(info.boxUrl, election.id);
      if (board.election.id !== election.id) throw new Error('다른 선거의 게시판이에요.');
      // 내가 아는 선거 정보(키 절차의 기록 포함)와 같은 선거의 게시판이어야 한다
      if (keygen && electionKeyHex(board.election) !== electionKeyHex(election))
        throw new Error('게시판의 선거 공개키가 확정된 것과 달라요. 복호화하지 않았어요.');
      const out = await runBoardJobAsync({
        kind: 'decrypt',
        board,
        index: key.index,
        x: key.x,
        ...(expected ? { expected: { entries: expected.entries, head: expected.head } } : {}),
      });
      if (out.kind !== 'decrypt')
        throw new Error(out.kind === 'error' ? out.reason : '복호화하지 못했어요.');
      await box.submitDecryptions(
        resolveBoxUrl(info.boxUrl, env.boxBaseUrl),
        election.id,
        key.index,
        out.shares,
      );
      return { index: key.index, ballots: new Set(board.entries.map((e) => e.token)).size };
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['box-election', info?.id] }),
        qc.invalidateQueries({ queryKey: ['admin-status', info?.id] }),
      ]),
  });
}

/** 가장 최근에 패스키를 만들지 못한 까닭. */
export { lastPasskeyRefusal } from '../models';
