import { useState } from 'react';

import {
  Button,
  Card,
  ConfirmDialog,
  Notice,
  Pill,
  SectionTitle,
  toast,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import {
  type AdminStatus,
  type ElectionVisibility,
  useSetVisibility,
} from '@/features/admin/viewmodels';
import {
  VISIBILITY_CHOICES,
  canSetVisibility,
  isOpenElectorate,
  visibilityCaveat,
  visibilityChangeNote,
  visibilityDescription,
  visibilityLabel,
  visibilityOf,
  visibilitySettled,
} from '@/features/election';

import { ElectionAddress } from './election-address';
import { VisibilityField } from './visibility-field';

/**
 * 관리 화면의 공개 범위: 지금 누구에게 보이는지와, 선거를 고칠 수 있는 사람에게는 바꾸는 단추.
 * 바꾸기 전에 화면 안의 창에서 한 번 더 묻는다. 결과를 공표했거나 끝난 선거는 넓히는 것만 된다.
 */
export function VisibilityCard({ id, status, canEdit }: VisibilityCard.Props) {
  const current = visibilityOf(status);
  const change = useSetVisibility(id);
  const [picked, setPicked] = useState<ElectionVisibility | null>(null);
  const settled = visibilitySettled(status.status);
  const blocked = VISIBILITY_CHOICES.map((c) => c.value).filter(
    (v) => !canSetVisibility(status.status, current, v),
  );
  const caveat = visibilityCaveat(current);
  const next = picked ?? current;

  return (
    <Card tone="admin" as="section" aria-label="공개 범위" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <SectionTitle>공개 범위</SectionTitle>
        <Pill tone={current === 'PUBLIC' ? 'neutral' : 'accent'}>{visibilityLabel(current)}</Pill>
      </div>
      <span className="text-ink-2 text-sm leading-[21px] break-words">
        {visibilityDescription(current)}
        {caveat ? ` ${caveat}` : ''}
      </span>
      {canEdit && (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          disabled={change.isPending}
          onClick={() => setPicked(current)}
        >
          {change.isPending ? '바꾸는 중이에요' : '공개 범위 바꾸기'}
        </Button>
      )}
      {canEdit && settled && current !== 'PUBLIC' && (
        <span className="text-ink-2 text-[13px] leading-[18px]">
          결과를 공표했거나 끝난 선거는 범위를 넓히는 것만 돼요.
        </span>
      )}
      {change.isError && <Notice tone="negative">{errorMessage(change.error)}</Notice>}
      <ElectionAddress id={id} status={status} />
      <ConfirmDialog
        open={picked !== null}
        title="공개 범위를 바꿀까요?"
        description={
          next === current
            ? '공고, 투표율, 결과를 누가 볼 수 있는지 골라 주세요. 바꾼 기록은 감사 기록에 남아요.'
            : `${visibilityChangeNote(current, next)} 바꾼 기록은 감사 기록에 남아요.`
        }
        confirmLabel="바꾸기"
        confirmDisabled={next === current}
        onCancel={() => setPicked(null)}
        onConfirm={() => {
          setPicked(null);
          change.mutate(next, { onSuccess: () => toast('공개 범위를 바꿨어요.') });
        }}
      >
        <VisibilityField
          value={next}
          onChange={setPicked}
          openElectorate={isOpenElectorate(status)}
          disabled={blocked}
        />
      </ConfirmDialog>
    </Card>
  );
}

export namespace VisibilityCard {
  export type Props = { id: string; status: AdminStatus; canEdit: boolean };
}
