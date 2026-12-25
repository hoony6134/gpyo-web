import { type SyntheticEvent, useState } from 'react';

import { Button, Notice, TextArea, TextField } from '@/common/components';
import { cn, formatShort } from '@/common/utils';
import {
  type MyQuota,
  QUOTA_REASON_MAX,
  accessErrorMessage,
  quotaRequestError,
  useRequestQuota,
} from '@/features/admin/viewmodels';

/**
 * 단체 수 한도를 다 쓴 사람에게 보여 주는 상자: 가장 최근 요청의 상태와, 한도를 늘려 달라는 요청.
 * 대기 중인 요청이 있으면 새로 낼 수 없다.
 */
export function QuotaRequestPanel({ quota, className }: QuotaRequestPanel.Props) {
  const send = useRequestQuota();
  const [requested, setRequested] = useState(String(Math.min(quota.quota + 10, quota.max)));
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const last = quota.request;
  const invalid = quotaRequestError({ reason, requested }, quota);
  const atMax = quota.quota >= quota.max;

  const submit = (e: SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setTouched(true);
    if (invalid || send.isPending) return;
    send.mutate({ reason, requested });
  };

  return (
    <section className={cn('bg-bg flex flex-col gap-3 rounded-[16px] p-4', className)}>
      <h2 className="m-0 text-[15px] leading-[22px] font-bold">
        {quota.used >= quota.quota
          ? `만들 수 있는 단체 ${quota.quota}개를 다 썼어요`
          : '단체가 더 필요한가요?'}
      </h2>
      {last?.status === 'PENDING' && (
        <Notice tone="accent">
          한도를 {last.requested}개로 늘려 달라고 {formatShort(last.createdAt)}에 요청했어요.
          운영진이 확인하면 여기에 결과가 보여요.
        </Notice>
      )}
      {last?.status === 'REJECTED' && (
        <Notice tone="warning">
          지난 요청은 받아들여지지 않았어요.
          {last.note && <span className="mt-1 block font-normal">운영진의 말: {last.note}</span>}
        </Notice>
      )}
      {last?.status === 'APPROVED' && (
        <Notice tone="positive">
          지난 요청으로 한도가 {last.granted}개가 됐어요.
          {last.note && <span className="mt-1 block font-normal">운영진의 말: {last.note}</span>}
        </Notice>
      )}
      {atMax ? (
        <p className="text-ink-2 m-0 text-sm leading-5">한도를 더 늘릴 수는 없어요.</p>
      ) : (
        last?.status !== 'PENDING' && (
          // 단체 만들기 폼 안에 놓일 수 있어서 form 을 겹치지 않고 버튼으로 보낸다
          <div className="flex flex-col gap-3">
            <p className="text-ink-2 m-0 text-sm leading-5">
              더 필요하면 한도를 늘려 달라고 요청할 수 있어요. 운영진이 사유를 보고 정해요.
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold">바라는 단체 수</span>
              <TextField
                inputMode="numeric"
                value={requested}
                onChange={(e) => setRequested(e.target.value)}
                className="bg-surface h-11 rounded-xl"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold">사유</span>
              <TextArea
                rows={3}
                maxLength={QUOTA_REASON_MAX}
                placeholder="예: 학과 행사마다 단체를 따로 두려고 해요."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="bg-surface rounded-xl"
              />
            </label>
            {touched && invalid && (
              <p className="text-negative m-0 text-[13px] leading-[18px] font-semibold">
                {invalid}
              </p>
            )}
            {send.isError && <Notice tone="negative">{accessErrorMessage(send.error)}</Notice>}
            <Button
              size="sm"
              variant="secondary"
              className="bg-surface self-start"
              disabled={send.isPending}
              onClick={submit}
            >
              {send.isPending ? '보내는 중이에요' : '한도 늘려 달라고 요청하기'}
            </Button>
          </div>
        )
      )}
    </section>
  );
}

export namespace QuotaRequestPanel {
  export type Props = { quota: MyQuota; className?: string };
}
