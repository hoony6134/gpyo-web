import { useSyncExternalStore } from 'react';

import { type Choice, type PreparedBallot } from '@/features/election/models';

// 고른 내용과 아직 내지 않은 표는 메모리에만 둔다. 새로 고치면 사라진다.
type Draft = { choices: (Choice | null)[]; prepared: PreparedBallot | null };

const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();
const EMPTY: Draft = { choices: [], prepared: null };

export const ballotDraft = {
  get: (id: string): Draft => drafts.get(id) ?? EMPTY,
  set(id: string, next: Draft) {
    drafts.set(id, next);
    listeners.forEach((l) => l());
  },
  clear(id: string) {
    drafts.delete(id);
    listeners.forEach((l) => l());
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useBallotDraft(id: string): Draft {
  return useSyncExternalStore(
    subscribe,
    () => ballotDraft.get(id),
    () => ballotDraft.get(id),
  );
}
