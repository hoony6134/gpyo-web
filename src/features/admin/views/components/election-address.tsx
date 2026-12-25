import { useState } from 'react';

import { Button, TextField, toast } from '@/common/components';
import { copyText } from '@/common/utils';
import { type AdminStatus, addressNote, electionAddress } from '@/features/admin/viewmodels';

/** 참여할 사람에게 보낼 투표 주소. 클립보드를 쓸 수 없는 브라우저에서는 주소를 골라 둔 칸을 보여 준다. */
export function ElectionAddress({ id, status }: ElectionAddress.Props) {
  const [manual, setManual] = useState(false);
  const url = electionAddress(window.location.origin, id);

  const copy = async () => {
    const copied = await copyText(url);
    setManual(!copied);
    if (copied) toast('투표 주소를 복사했어요.');
  };

  return (
    <div className="border-line flex flex-col gap-2.5 border-t pt-4">
      <span className="text-[15px] font-semibold">투표 주소</span>
      <span className="text-ink-2 text-[13px] leading-[18px]">{addressNote(status)}</span>
      <Button size="sm" variant="secondary" className="self-start" onClick={() => void copy()}>
        투표 주소 복사
      </Button>
      {manual && (
        <label className="flex flex-col gap-1.5">
          <span role="status" className="text-warning text-[13px] leading-[18px] font-semibold">
            이 브라우저에서는 복사하지 못했어요. 아래 주소를 골라 직접 복사해 주세요.
          </span>
          <TextField
            readOnly
            autoFocus
            aria-label="투표 주소"
            value={url}
            onFocus={(e) => e.target.select()}
            onClick={(e) => e.currentTarget.select()}
          />
        </label>
      )}
    </div>
  );
}

export namespace ElectionAddress {
  export type Props = { id: string; status: AdminStatus };
}
