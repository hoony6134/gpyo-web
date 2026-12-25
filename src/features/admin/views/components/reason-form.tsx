import { type ReactNode, useId, useState } from 'react';

import { Button, ConfirmDialog, Notice, TextArea, TextField } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { ACTION_REASON_MAX } from '@/features/admin/viewmodels';

/**
 * 되돌리기 어려운 일을 하기 전에 이유를 받고 한 번 더 묻는 입력.
 * "실행" 단추를 누르면 확인 창이 뜨고, 거기서 확인해야 onSubmit 이 불린다.
 */
export function ReasonForm({
  label,
  placeholder,
  hint,
  optional = false,
  blocked = false,
  submitLabel,
  confirm,
  typeToConfirm,
  busy,
  error,
  onSubmit,
  onCancel,
  children,
}: ReasonForm.Props) {
  const id = useId();
  const [reason, setReason] = useState('');
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState('');
  const typedId = useId();
  const ready = !blocked && (optional || reason.trim().length > 0);

  return (
    <div className="bg-bg flex flex-col gap-2.5 rounded-xl p-4">
      {children}
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <TextArea
        id={id}
        rows={2}
        maxLength={ACTION_REASON_MAX}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={placeholder}
        className="bg-surface border-line-strong border"
      />
      {hint && <span className="text-ink-2 text-[13px] leading-[18px]">{hint}</span>}
      {error != null && <Notice tone="negative">{errorMessage(error)}</Notice>}
      <div className="flex flex-wrap gap-2.5">
        <Button
          size="sm"
          disabled={busy || !ready}
          onClick={() => {
            setTyped('');
            setAsking(true);
          }}
        >
          {busy ? '처리하는 중이에요' : submitLabel}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onCancel}>
          그만두기
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        title={confirm.title}
        description={confirm.description}
        confirmLabel={confirm.confirmLabel}
        confirmDisabled={typeToConfirm !== undefined && typed.trim() !== typeToConfirm.trim()}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          onSubmit(reason, typed);
        }}
      >
        {typeToConfirm !== undefined && (
          <>
            <label htmlFor={typedId} className="text-sm font-semibold break-words">
              계속하려면 선거 제목 “{typeToConfirm}”을 그대로 적어 주세요.
            </label>
            <TextField
              id={typedId}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
            />
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}

export namespace ReasonForm {
  export type Props = {
    label: string;
    placeholder?: string;
    hint?: ReactNode;
    /** 이유를 비워도 되는지 */
    optional?: boolean;
    /** 다른 입력이 아직 채워지지 않아 실행할 수 없는지 */
    blocked?: boolean;
    submitLabel: string;
    confirm: { title: string; description: ReactNode; confirmLabel: string };
    /** 확인 창에서 이 글자를 그대로 적어야 실행할 수 있다 (선거 제목) */
    typeToConfirm?: string;
    busy: boolean;
    error?: unknown;
    onSubmit: (reason: string, typed: string) => void;
    onCancel: () => void;
    /** 이유 위에 놓는 다른 입력 (새 종료 시각, 학번) */
    children?: ReactNode;
  };
}
