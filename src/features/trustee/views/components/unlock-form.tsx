import { useId, useState } from 'react';

import { Button, TextArea } from '@/common/components';
import { type UnlockMethod, type UnlockNeed, inspectPhrase } from '@/features/trustee/viewmodels';

/**
 * 패스키나 복구 문구로 확인하고 일을 시작하는 버튼들.
 * 이미 확인해 둔 화면이면 버튼 하나만 보인다. 복구 문구는 눌렀을 때만 입력 칸이 열린다.
 */
export function UnlockForm({ need, verb, busy, busyLabel, onSubmit }: UnlockForm.Props) {
  const [typing, setTyping] = useState(false);
  const [words, setWords] = useState('');
  const hintId = useId();

  if (need.ready)
    return (
      <Button size="md" disabled={busy} onClick={() => onSubmit(null)}>
        {busy ? busyLabel : verb}
      </Button>
    );

  const state = inspectPhrase(words);
  return (
    <div className="flex flex-col gap-2.5">
      {need.passkey && (
        <Button size="md" disabled={busy} onClick={() => onSubmit({ kind: 'passkey' })}>
          {busy && !typing ? busyLabel : `패스키로 ${verb}`}
        </Button>
      )}
      {need.phrase && !typing && (
        <Button
          size="md"
          variant={need.passkey ? 'secondary' : 'primary'}
          disabled={busy}
          onClick={() => setTyping(true)}
        >
          복구 문구로 {verb}
        </Button>
      )}
      {need.phrase && typing && (
        <form
          className="flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) onSubmit({ kind: 'phrase', words });
          }}
        >
          <TextArea
            rows={4}
            lang="ko"
            aria-label="복구 문구"
            aria-describedby={hintId}
            placeholder="보관해 둔 낱말 24개를 차례대로 띄어 써 주세요"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={words}
            onChange={(e) => setWords(e.target.value)}
          />
          <span id={hintId} className="text-ink-2 text-[13px] leading-[18px]">
            낱말 {state.count}개를 썼어요. 모두 {state.total}개예요.
            {state.unknown.length > 0 && ` ${state.unknown.join(', ')}번째 낱말은 목록에 없어요.`}
          </span>
          <Button type="submit" size="md" disabled={busy || !state.complete}>
            {busy ? busyLabel : `복구 문구로 ${verb}`}
          </Button>
        </form>
      )}
    </div>
  );
}

export namespace UnlockForm {
  export type Props = {
    need: UnlockNeed;
    /** 버튼에 쓸 말. "패스키로 ○○", "복구 문구로 ○○" 로 이어 붙는다 */
    verb: string;
    busy: boolean;
    busyLabel: string;
    onSubmit: (method: UnlockMethod | null) => void;
  };
}
