import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react';

import { Button, buttonClass } from '../button';

/**
 * 되돌리기 번거로운 일을 하기 전에 한 번 더 묻는 창. 좁은 화면에서는 아래에서 올라온 판처럼 보인다.
 * 열리면 취소 버튼으로 초점이 가고, Esc 나 바깥을 누르면 닫히며, 닫히면 열기 전의 자리로 초점이 돌아간다.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = '취소',
  onConfirm,
  onCancel,
}: ConfirmDialog.Props) {
  const titleId = useId();
  const descId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancel.current?.focus();
    return () => before?.focus();
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key !== 'Tab') return;
    // 초점이 창 밖으로 나가지 않게 처음과 끝을 잇는다
    const buttons = panel.current?.querySelectorAll<HTMLElement>('button') ?? [];
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(23,26,31,0.45)] p-3 min-[520px]:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className="bg-surface text-ink box-border flex w-full max-w-[420px] flex-col rounded-[24px] p-6 pb-[max(env(safe-area-inset-bottom),24px)]"
      >
        <h2 id={titleId} className="m-0 text-[19px] leading-[26px] font-bold tracking-[-0.3px]">
          {title}
        </h2>
        {description && (
          <p id={descId} className="text-ink-2 m-0 mt-2 text-[15px] leading-[22px]">
            {description}
          </p>
        )}
        <div className="mt-6 flex gap-2.5">
          <button
            ref={cancel}
            type="button"
            className={buttonClass({ variant: 'secondary', size: 'md', className: 'flex-1' })}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <Button size="md" className="flex-1 shadow-none" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export namespace ConfirmDialog {
  export type Props = {
    open: boolean;
    title: string;
    description?: ReactNode;
    confirmLabel: string;
    cancelLabel?: string;
    onConfirm: () => void;
    onCancel: () => void;
  };
}
