import { useCallback, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { env, isHttpError } from '@/common/lib';
import { downloadText } from '@/common/utils';
import { useSubmitTrusteeKey } from '@/features/admin';
import {
  type ElectionInfo,
  box,
  fetchBoard,
  resolveBoxUrl,
  runBoardJobAsync,
} from '@/features/election';
import {
  type TrusteeKeyFile,
  type TrusteePublic,
  generateTrusteeKey,
  keyFileName,
  parseKeyFile,
} from '@/features/trustee/models';

/**
 * 키 만들기 → 비밀키 파일 저장 → 공개키 제출.
 * 비밀키는 이 훅의 상태(메모리)와 내려받은 파일에만 있다. 서버로 가는 것은 { h, pok } 뿐이다.
 */
export function useTrusteeKeygen(electionId: string, index: number | undefined) {
  const [key, setKey] = useState<{ file: TrusteeKeyFile; pub: TrusteePublic } | null>(null);
  const [saved, setSaved] = useState(false);
  const submit = useSubmitTrusteeKey(electionId);

  const generate = useCallback(() => {
    if (index === undefined) return;
    setKey(generateTrusteeKey(electionId, index));
    setSaved(false);
  }, [electionId, index]);

  const save = useCallback(() => {
    if (!key) return;
    downloadText(keyFileName(key.file), JSON.stringify(key.file, null, 2));
    setSaved(true);
  }, [key]);

  const send = useCallback(() => {
    if (key && saved) submit.mutate(key.pub, { onSuccess: () => setKey(null) });
  }, [key, saved, submit]);

  return { generated: !!key, saved, generate, save, send, submit };
}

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
 * 마감 후: 비밀키 파일을 읽고, 게시판을 내려받아 검증하면서 내 몫을 계산해 투표함에 낸다.
 * 비밀키는 워커로만 넘어가고 네트워크로는 나가지 않는다.
 */
export function useTrusteeDecrypt(info: ElectionInfo | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const election = info?.election;
      const mine = info?.me.trustee;
      if (!info || !election || !mine) throw new Error('선거 정보를 불러오지 못했어요.');
      const key = parseKeyFile(await file.text(), {
        electionId: election.id,
        trustees: election.trustees,
      });
      if (key.index !== mine.index)
        throw new Error(
          `${key.index + 1}번 위원의 비밀키 파일이에요. 나는 ${mine.index + 1}번 위원이에요.`,
        );
      const board = await fetchBoard(info.boxUrl, election.id);
      if (board.election.id !== election.id) throw new Error('다른 선거의 게시판이에요.');
      const out = await runBoardJobAsync({ kind: 'decrypt', board, index: key.index, x: key.x });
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
