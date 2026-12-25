import { useSyncExternalStore } from 'react';

type Item = { id: number; message: string };

let items: Item[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** 화면 아래에 잠깐 뜨는 알림. */
export function toast(message: string, ms = 2600) {
  const id = ++seq;
  items = [...items, { id, message }];
  emit();
  setTimeout(() => {
    items = items.filter((i) => i.id !== id);
    emit();
  }, ms);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function Toaster() {
  const list = useSyncExternalStore(
    subscribe,
    () => items,
    () => items,
  );
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+24px)] z-50 flex flex-col items-center gap-2 px-5"
    >
      {list.map((i) => (
        <div
          key={i.id}
          role="status"
          className="bg-ink max-w-[440px] rounded-[14px] px-4 py-3 text-[15px] leading-[22px] font-semibold text-white"
        >
          {i.message}
        </div>
      ))}
    </div>
  );
}
