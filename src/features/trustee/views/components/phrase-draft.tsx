import { type ReactNode, useState } from 'react';

import { Button, ConfirmDialog, Notice, TextField } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { cn } from '@/common/utils';
import { type usePhraseDraft } from '@/features/trustee/viewmodels';

/**
 * 새 복구 문구를 한 번 보여 주고, 보관했는지 몇 낱말을 다시 받아 확인한다.
 * 문구는 화면에만 있고 어디에도 저장하지 않는다.
 */
export function PhraseDraft({
  draft,
  finishLabel,
  busyLabel,
  extra,
  allowSkipPasskey,
}: PhraseDraft.Props) {
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inputs, setInputs] = useState<string[]>([]);
  if (!draft.words) return null;
  const busy = draft.finish.isPending;

  if (draft.step === 'write')
    return (
      <div className="flex flex-col gap-3.5">
        <span className="text-[15px] leading-[22px] font-semibold">
          복구 문구예요. 순서 그대로 안전한 곳에 보관해 주세요.
        </span>
        <ol
          translate="no"
          aria-label="복구 문구 낱말"
          className="bg-bg m-0 grid list-none grid-cols-2 gap-x-4 gap-y-2 rounded-[14px] p-4 min-[520px]:grid-cols-3 min-[760px]:grid-cols-4"
        >
          {draft.words.map((w, i) => (
            <li key={i} className="flex items-baseline gap-2 text-[15px] leading-[22px]">
              <span className="text-ink-2 w-5 shrink-0 text-right text-[13px] tabular-nums">
                {i + 1}
              </span>
              <span className="font-semibold">{w}</span>
            </li>
          ))}
        </ol>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(draft.words!.join(' '))
              .then(() => setCopied(true))
              .catch(() => setCopied(false));
          }}
        >
          {copied ? '복사했어요' : '복구 문구 복사하기'}
        </Button>
        <Notice tone="warning" icon={false}>
          준비를 마치면 다시 볼 수 없어요. 비밀번호 관리자의 보안 메모에 넣어 두거나 적어서 보관해
          주세요. 메신저나 메일로 보내거나 사진첩에 남기지는 말아 주세요.
        </Notice>
        <Button size="md" onClick={() => setAsking(true)}>
          보관했어요
        </Button>
        <Button size="sm" variant="text" onClick={draft.cancel}>
          그만두기
        </Button>
        <ConfirmDialog
          open={asking}
          title="복구 문구를 보관했나요?"
          description="다음 단계에서 보관한 낱말 몇 개를 물어봐요. 낱말 24개와 순서를 한 번 더 확인해 주세요."
          confirmLabel="네, 보관했어요"
          cancelLabel="다시 볼게요"
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            setInputs([]);
            draft.written();
          }}
        />
      </div>
    );

  const filled = draft.positions.every((_, i) => (inputs[i] ?? '').trim() !== '');
  return (
    <form
      className="flex flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && filled) draft.finish.mutate({ inputs });
      }}
    >
      <span className="text-[15px] leading-[22px] font-semibold">
        보관해 둔 복구 문구를 보고 아래 낱말을 써 주세요.
      </span>
      <div className="grid grid-cols-2 gap-2.5">
        {draft.positions.map((p, i) => (
          <label key={p} className="flex min-w-0 flex-col gap-1.5">
            <span className="text-ink-2 text-[13px] leading-[18px]">{p + 1}번째 낱말</span>
            <TextField
              lang="ko"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={draft.wrong.includes(p)}
              className={cn(draft.wrong.includes(p) && 'outline-negative outline-2')}
              value={inputs[i] ?? ''}
              onChange={(e) =>
                setInputs((prev) => {
                  const next = [...prev];
                  next[i] = e.target.value;
                  return next;
                })
              }
            />
          </label>
        ))}
      </div>
      {extra}
      <Button type="submit" size="md" disabled={busy || !filled}>
        {busy ? busyLabel : finishLabel}
      </Button>
      {draft.finish.isError && <Notice tone="negative">{errorMessage(draft.finish.error)}</Notice>}
      {allowSkipPasskey && draft.passkeyCancelled && (
        <Button
          size="sm"
          variant="text"
          disabled={busy}
          onClick={() => draft.finish.mutate({ inputs, skipPasskey: true })}
        >
          패스키 없이 복구 문구만 쓰기
        </Button>
      )}
      <Button size="sm" variant="text" disabled={busy} onClick={draft.back}>
        문구 다시 보기
      </Button>
    </form>
  );
}

export namespace PhraseDraft {
  export type Props = {
    draft: ReturnType<typeof usePhraseDraft>;
    finishLabel: string;
    busyLabel: string;
    /** 확인 단계에서 낱말 칸 아래에 더 받을 것 */
    extra?: ReactNode;
    allowSkipPasskey?: boolean;
  };
}
