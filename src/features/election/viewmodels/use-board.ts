import { useMutation } from '@tanstack/react-query';

import { env, isHttpError } from '@/common/lib';
import { downloadText } from '@/common/utils';
import {
  type BoardJob,
  type BoardJobResult,
  type BoardReport,
  type ElectionResult,
  resolveBoxUrl,
  runBoardJob,
} from '@/features/election/models';

import { box, elections } from './clients';

/** 게시판 검증·부분 복호화를 워커에서 돌린다. 워커를 쓸 수 없으면 그 자리에서 돌린다. */
export function runBoardJobAsync(job: BoardJob): Promise<BoardJobResult> {
  if (typeof Worker === 'undefined') return Promise.resolve(runBoardJob(job));
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../models/board.worker.ts', import.meta.url), {
      type: 'module',
    });
    const done = (r: BoardJobResult) => {
      worker.terminate();
      resolve(r);
    };
    worker.onmessage = (e: MessageEvent<BoardJobResult>) => done(e.data);
    worker.onerror = (e) =>
      done({ kind: 'error', reason: e.message || '검증을 실행하지 못했어요.' });
    worker.postMessage(job);
  });
}

export const fetchBoard = (boxUrl: string, electionId: string) =>
  box.board(resolveBoxUrl(boxUrl, env.boxBaseUrl), electionId);

export type BoardCheck = BoardReport & { result: ElectionResult | null };

/**
 * 투표함에서 게시판을 내려받아 이 브라우저에서 전부 다시 검증한다.
 * 공표된 결과가 있으면 그 값과도 맞춰 본다.
 */
export function useBoardCheck(electionId: string, boxUrl: string | undefined) {
  return useMutation({
    mutationFn: async (): Promise<BoardCheck> => {
      if (!boxUrl) throw new Error('투표함 주소를 불러오지 못했어요.');
      const [board, result] = await Promise.all([
        fetchBoard(boxUrl, electionId),
        elections.result(electionId).catch((e) => {
          if (isHttpError(e)) return null; // 아직 공표 전
          throw e;
        }),
      ]);
      const out = await runBoardJobAsync({
        kind: 'verify',
        board,
        expect: { electionId, result: result ?? undefined },
      });
      if (out.kind === 'verify') return { ...out.report, result };
      return {
        ok: false,
        reason: out.kind === 'error' ? out.reason : '검증을 실행하지 못했어요.',
        result,
      };
    },
  });
}

/** 독립 검증기에 넣을 수 있게 게시판 기록을 파일로 받는다. */
export function useBoardDownload(electionId: string, boxUrl: string | undefined) {
  return useMutation({
    mutationFn: async () => {
      if (!boxUrl) throw new Error('투표함 주소를 불러오지 못했어요.');
      const board = await fetchBoard(boxUrl, electionId);
      downloadText(`gpyo-board-${electionId}.json`, JSON.stringify(board));
    },
  });
}

/** 검증 코드가 게시판에 있는지 투표함에 묻는다. */
export function useReceiptLookup(electionId: string, boxUrl: string | undefined) {
  return useMutation({
    mutationFn: async (receipt: string) => {
      if (!boxUrl) throw new Error('투표함 주소를 불러오지 못했어요.');
      if (!/^[0-9a-f]{64}$/.test(receipt)) throw new Error('검증 코드는 16진수 64자예요.');
      return box.findReceipt(resolveBoxUrl(boxUrl, env.boxBaseUrl), electionId, receipt);
    },
  });
}
