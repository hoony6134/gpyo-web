import { api } from '@/common/lib';
import {
  type KeyValueStore,
  createBoxClient,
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

export const elections = electionApi(api);
export const box = createBoxClient();
export const voteStore = createVoteStore(deviceStorage());
