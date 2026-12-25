import { useCallback, useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { env } from '@/common/lib';
import { downloadText } from '@/common/utils';
import { useSubmitTrusteeKey } from '@/features/admin';
import {
  type ElectionJson,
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
 * 마감 후: 비밀키 파일을 읽고, 게시판을 내려받아 검증하면서 내 몫을 계산해 투표함에 낸다.
 * 비밀키는 워커로만 넘어가고 네트워크로는 나가지 않는다.
 */
export function useTrusteeDecrypt(election: ElectionJson | undefined, boxUrl: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      if (!election || !boxUrl) throw new Error('선거 정보를 불러오지 못했어요.');
      const key = parseKeyFile(await file.text(), {
        electionId: election.id,
        trustees: election.trustees,
      });
      const board = await fetchBoard(boxUrl, election.id);
      if (board.election.id !== election.id) throw new Error('다른 선거의 게시판이에요.');
      const out = await runBoardJobAsync({ kind: 'decrypt', board, index: key.index, x: key.x });
      if (out.kind !== 'decrypt')
        throw new Error(out.kind === 'error' ? out.reason : '복호화하지 못했어요.');
      await box.submitDecryptions(
        resolveBoxUrl(boxUrl, env.boxBaseUrl),
        election.id,
        key.index,
        out.shares,
      );
      return { index: key.index, ballots: new Set(board.entries.map((e) => e.token)).size };
    },
    onSettled: () => election && qc.invalidateQueries({ queryKey: ['admin-status', election.id] }),
  });
}
