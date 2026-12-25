/// <reference lib="webworker" />
// 게시판 검증과 부분 복호화는 표가 많으면 오래 걸린다. 화면이 멈추지 않게 워커에서 돌린다.
import { type BoardJob, runBoardJob } from './board';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<BoardJob>) => {
  self.postMessage(runBoardJob(event.data));
};
