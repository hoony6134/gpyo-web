import { api, sessionStore } from '@/common/lib';
import {
  type KeyValueStore,
  createBoxClient,
  createPinStore,
  createVoteStore,
  electionApi,
  memoryStorage,
} from '@/features/election/models';

function deviceStorage(): KeyValueStore {
  try {
    const s = globalThis.localStorage;
    s.setItem('gpyo.probe', '1');
    s.removeItem('gpyo.probe');
    return s;
  } catch {
    return memoryStorage();
  }
}

const device = deviceStorage();

export const elections = electionApi(api);
export const box = createBoxClient();
/** 선거마다 처음 본 선거 지문 */
export const pins = createPinStore(device);
// 투표권과 검증 코드는 지금 로그인한 사용자의 것만 읽고 쓴다
export const voteStore = createVoteStore(device, () => sessionStore.get()?.user.id ?? null);
