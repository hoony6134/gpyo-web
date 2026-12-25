import { useRef } from 'react';

import {
  BackLink,
  Button,
  Card,
  InfoRow,
  Notice,
  PageLead,
  PageTitle,
  Pill,
  VoterShell,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatNumber } from '@/common/utils';
import { useAdminStatus } from '@/features/admin';
import { phaseOf, statusBadge, useElection } from '@/features/election';
import { useTrusteeDecrypt, useTrusteeKeygen } from '@/features/trustee/viewmodels';

export function TrusteePage({ id, userId }: TrusteePage.Props) {
  const detail = useElection(id).data;
  const statusQuery = useAdminStatus(id);
  const me = statusQuery.data?.trustees.find((t) => t.userId === userId);
  const keygen = useTrusteeKeygen(id, me?.index);
  const decrypt = useTrusteeDecrypt(detail?.election, detail?.boxUrl);
  const fileInput = useRef<HTMLInputElement>(null);

  const status = detail?.status;
  const badge = status ? statusBadge(status) : null;
  const beforeFreeze = status === 'DRAFT' || status === 'ROSTER_REVIEW';
  const afterClose = !!status && phaseOf(status) === 'counting';

  return (
    <VoterShell tone="grouped" as="main">
      <BackLink to="/" />
      <div className="mt-1 flex items-center gap-2">
        {badge && <Pill tone={badge.tone}>{badge.label}</Pill>}
        <span className="text-ink-2 min-w-0 text-[13px] leading-[18px]">
          {detail?.election.title}
        </span>
      </div>
      <PageTitle className="mt-2.5">개표 위원</PageTitle>
      <PageLead>비밀키는 이 기기에서 만들고 파일로만 보관해요. 서버로 보내지 않아요.</PageLead>

      {statusQuery.isError && (
        <Notice tone="negative" className="mt-5">
          {errorMessage(statusQuery.error)}
        </Notice>
      )}
      {statusQuery.data && !me && (
        <Notice tone="warning" className="mt-5">
          이 선거의 개표 위원으로 지정되지 않았어요.
        </Notice>
      )}

      {me && (
        <>
          <Card className="mt-5 flex flex-col gap-3.5">
            <InfoRow label="내 순번">{me.index + 1}번 위원</InfoRow>
            <InfoRow label="공개키">
              {me.keySubmitted ? (
                <span className="text-positive">제출함</span>
              ) : (
                '아직 내지 않았어요'
              )}
            </InfoRow>
            <InfoRow label="부분 복호화">
              {me.decryptionSubmitted ? (
                <span className="text-positive">제출함</span>
              ) : (
                '아직 내지 않았어요'
              )}
            </InfoRow>
          </Card>

          {!me.keySubmitted && (
            <Card className="mt-3 flex flex-col gap-3.5">
              <span className="text-[17px] leading-6 font-bold">1. 키 만들기</span>
              {!beforeFreeze ? (
                <Notice tone="warning">선거가 확정된 뒤에는 키를 낼 수 없어요.</Notice>
              ) : (
                <>
                  <Notice tone="warning" icon={false}>
                    비밀키 파일을 잃으면 이 선거는 개표할 수 없어요. 다른 사람에게 주지 마세요.
                  </Notice>
                  <Button
                    size="md"
                    variant={keygen.generated ? 'secondary' : 'primary'}
                    onClick={keygen.generate}
                  >
                    {keygen.generated ? '키 다시 만들기' : '키 만들기'}
                  </Button>
                  <Button
                    size="md"
                    variant={keygen.generated && !keygen.saved ? 'primary' : 'secondary'}
                    disabled={!keygen.generated}
                    onClick={keygen.save}
                  >
                    {keygen.saved ? '비밀키 파일 다시 저장' : '비밀키 파일 저장'}
                  </Button>
                  <Button
                    size="md"
                    disabled={!keygen.saved || keygen.submit.isPending}
                    onClick={keygen.send}
                  >
                    공개키 제출
                  </Button>
                  {keygen.submit.isError && (
                    <Notice tone="negative">{errorMessage(keygen.submit.error)}</Notice>
                  )}
                </>
              )}
            </Card>
          )}
          {keygen.submit.isSuccess && (
            <Notice tone="positive" className="mt-3">
              공개키를 냈어요. 비밀키 파일은 개표 때까지 잘 보관해 주세요.
            </Notice>
          )}

          {me.keySubmitted && (
            <Card className="mt-3 flex flex-col gap-3.5">
              <span className="text-[17px] leading-6 font-bold">2. 부분 복호화</span>
              {!afterClose ? (
                <span className="text-ink-2 text-[15px] leading-[22px]">
                  투표가 마감된 뒤에 할 수 있어요.
                </span>
              ) : (
                <>
                  <span className="text-ink-2 text-[15px] leading-[22px]">
                    보관한 비밀키 파일을 고르면, 게시판을 내려받아 검증한 뒤 합계에 대한 내 몫만
                    계산해서 투표함에 내요.
                  </span>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    aria-label="비밀키 파일"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) decrypt.mutate(file);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    size="md"
                    disabled={decrypt.isPending || me.decryptionSubmitted}
                    onClick={() => fileInput.current?.click()}
                  >
                    {decrypt.isPending
                      ? '계산하는 중'
                      : me.decryptionSubmitted
                        ? '이미 제출했어요'
                        : '비밀키 파일 고르고 제출'}
                  </Button>
                  {decrypt.isError && (
                    <Notice tone="negative">{errorMessage(decrypt.error)}</Notice>
                  )}
                  {decrypt.isSuccess && (
                    <Notice tone="positive">
                      표 {formatNumber(decrypt.data.ballots)}장의 합계에 대한 내 몫을 냈어요.
                    </Notice>
                  )}
                </>
              )}
            </Card>
          )}
        </>
      )}
    </VoterShell>
  );
}

export namespace TrusteePage {
  export type Props = { id: string; userId: string };
}
