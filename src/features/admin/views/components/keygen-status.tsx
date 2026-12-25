import { useState } from 'react';

import { Button, ConfirmDialog, Notice } from '@/common/components';
import { errorMessage } from '@/common/lib';
import {
  type AdminStatus,
  KEYGEN_STAGE_LABEL,
  keyThresholdAdvice,
  useRestartKeygen,
} from '@/features/admin/viewmodels';
import { KeyFingerprint, keyModeLine, verdictLine } from '@/features/election';

/**
 * 문턱 방식(실험 기능)의 키 절차를 관리자에게 보여 준다: 어느 단계인지, 누구를 기다리는지,
 * 불만이 올라와 무효가 됐는지, 끝났다면 선거 공개키가 무엇인지. 초안에서는 절차를 다시 시작할 수 있다.
 */
export function KeygenStatus({ id, status, draft, canEdit }: KeygenStatus.Props) {
  const restart = useRestartKeygen(id);
  const [asking, setAsking] = useState(false);
  const mode = status.keyMode;
  if (mode?.mode !== 'THRESHOLD') return null;
  const keygen = status.keygen ?? null;
  const name = (i: number) => {
    const t = status.trustees.find((x) => x.index === i);
    return t ? `${i + 1}번 ${t.name}` : `${i + 1}번`;
  };
  const advice =
    draft && mode.threshold !== null ? keyThresholdAdvice(mode.threshold, mode.trustees) : null;
  const running = keygen && keygen.stage !== 'complete' && keygen.stage !== 'aborted';

  return (
    <div className="flex flex-col gap-3">
      <span className="text-[15px] leading-[22px] font-semibold">
        {keyModeLine(mode)}. 실험 기능이에요.
      </span>
      {advice && <Notice tone="warning">{advice}</Notice>}
      {draft && !keygen && mode.trustees > 0 && !advice && (
        <Notice tone="warning">키 절차를 시작하지 못했어요. 위원을 다시 지정해 주세요.</Notice>
      )}
      {draft && running && (
        <span className="text-ink-2 text-sm leading-[21px]">
          키 절차는 {KEYGEN_STAGE_LABEL[keygen.stage as keyof typeof KEYGEN_STAGE_LABEL]} 단계예요.{' '}
          {keygen.waiting.length > 0
            ? `${keygen.waiting.map(name).join(', ')} 위원을 기다리고 있어요.`
            : ''}{' '}
          위원은 각자 개표 위원 화면을 열어 두면 차례가 올 때 이어서 올려요.
        </span>
      )}
      {keygen?.stage === 'aborted' && (
        <Notice tone="negative">
          키 절차가 무효가 됐어요. {keygen.verdicts.map((v) => verdictLine(v, name)).join(' ')} 이
          절차로 만든 키는 쓸 수 없어요. 위원들과 상황을 확인한 뒤 키 절차를 다시 시작해 주세요.
        </Notice>
      )}
      {status.publicKey && (
        <>
          <span className="text-sm font-semibold">선거 공개키</span>
          <KeyFingerprint value={status.publicKey} label="선거 공개키" />
          <span className="text-ink-2 text-[13px] leading-[18px]">
            {draft
              ? '위원들이 각자 화면에 보이는 이 값을 서로 직접 견줘 봐야 해요. 모두 같다는 답을 들은 뒤에 확정해 주세요. 이 화면의 값은 서버가 계산해 준 것이라, 위원의 기기가 계산한 값과 견줘야 의미가 있어요.'
              : '위원들이 키 절차에서 서로 견준 값이에요. 이 화면의 값은 서버가 알려 준 것이에요.'}
          </span>
        </>
      )}
      {draft && canEdit && keygen && (
        <>
          <Button
            size="sm"
            className="self-start"
            variant={keygen.stage === 'aborted' ? 'primary' : 'secondary'}
            disabled={restart.isPending}
            onClick={() => setAsking(true)}
          >
            {restart.isPending ? '다시 시작하는 중이에요' : '키 절차 다시 시작'}
          </Button>
          {restart.isError && <Notice tone="negative">{errorMessage(restart.error)}</Notice>}
        </>
      )}
      <ConfirmDialog
        open={asking}
        title="키 절차를 다시 시작할까요?"
        description="지금까지 위원들이 올린 기록을 버리고 처음부터 다시 해요. 위원 모두가 개표 위원 화면을 다시 열어야 해요. 위원이 맡겨 둔 비밀은 그대로 써요."
        confirmLabel="다시 시작"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          restart.mutate();
        }}
      />
    </div>
  );
}

export namespace KeygenStatus {
  export type Props = { id: string; status: AdminStatus; draft: boolean; canEdit: boolean };
}
