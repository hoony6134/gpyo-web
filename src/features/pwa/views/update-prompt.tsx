import { usePwaUpdate } from '@/features/pwa/viewmodels';

/** 새 버전이 있을 때 화면 아래에 뜨는 안내. 누르기 전에는 바뀌지 않는다. */
export function UpdatePrompt() {
  const { ready, apply, dismiss } = usePwaUpdate();
  if (!ready) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+16px)] z-40 flex justify-center px-4"
    >
      <div className="bg-ink flex w-full max-w-[448px] items-center gap-3 rounded-2xl py-2.5 pr-2.5 pl-4 text-white">
        <span className="min-w-0 flex-1 text-[15px] leading-[22px] font-semibold">
          새 버전이 있어요
        </span>
        <button
          type="button"
          onClick={dismiss}
          className="h-11 rounded-xl border-0 bg-transparent px-3 text-[15px] font-semibold text-white/70"
        >
          나중에
        </button>
        <button
          type="button"
          onClick={apply}
          className="text-ink h-11 rounded-xl border-0 bg-white px-4 text-[15px] font-semibold"
        >
          새로 고침
        </button>
      </div>
    </div>
  );
}
