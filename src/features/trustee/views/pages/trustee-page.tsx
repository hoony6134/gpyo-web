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
import {
  ForcedTallyNotice,
  KeyFingerprint,
  keyModeLine,
  quorumPctOf,
  shortHead,
  statusBadge,
  useElectionInfo,
  useReleaseTally,
} from '@/features/election';
import {
  electionKeyHex,
  useCeremony,
  useDecryptionStatus,
  useEscrowImport,
  useKeyVault,
  useSecretImport,
  useTrusteeDecrypt,
  useTrusteeKeygen,
} from '@/features/trustee/viewmodels';

import { CeremonyCard } from '../components/ceremony-card';
import { UnlockForm } from '../components/unlock-form';
import { VaultCard } from '../components/vault-card';

/**
 * 개표 위원 화면. 위원은 관리자가 아니므로 진행 현황(/admin)은 읽지 않는다:
 * 내 순번과 공개키 제출 여부는 선거 정보의 me.trustee 에서, 부분 복호화 제출 여부는 투표함에서 읽는다.
 */
export function TrusteePage({ id }: TrusteePage.Props) {
  const infoQuery = useElectionInfo(id);
  const info = infoQuery.data;
  const me = info?.me.trustee ?? null;
  const decryptions = useDecryptionStatus(info);
  const vault = useKeyVault();
  const keygen = useTrusteeKeygen(id, me?.index, vault);
  const decrypt = useTrusteeDecrypt(info, vault);
  const importer = useEscrowImport(info, vault);
  const release = useReleaseTally(id);
  // 문턱 방식(실험 기능): 공개키를 따로 내지 않고 키 절차를 함께 치른다
  const threshold = info?.keyMode?.mode === 'THRESHOLD';
  const ceremony = useCeremony(id, info, vault);
  const secretImporter = useSecretImport(info, vault);
  // 개표 기준이 있는 선거는 기준 충족을 확인받기 전까지 투표함이 부분 복호화를 받지 않는다
  const held = decryptions.data?.held === true;
  const fileInput = useRef<HTMLInputElement>(null);

  const status = info?.status;
  const badge = status ? statusBadge(status) : null;
  const beforeFreeze = status === 'DRAFT';
  // 투표함은 마감 뒤, 전원이 내기 전까지만 부분 복호화를 받는다
  const afterClose = status === 'CLOSED';
  const decrypted = decrypt.isSuccess || (!!me && !!decryptions.data?.submitted.includes(me.index));
  const finished = status === 'TALLIED' || status === 'PUBLISHED';
  // 이 선거에 등록된 내 공개키의 보관분. 문턱 방식에서는 맡겨 둔 비밀이고, 키 절차를 다시 시작하면 등록이 풀려도 그대로 쓴다
  const escrow =
    (me &&
      (threshold
        ? ceremony.escrow && { ...ceremony.escrow, kind: 'threshold' as const }
        : vault.vault?.escrows.find((e) => e.electionId === id && e.registered))) ||
    null;
  const ready = !!vault.vault?.phrase;
  const modeLine = keyModeLine(info?.keyMode);
  const closing = info?.closing ?? null;
  const required = decryptions.data?.required;
  const collected = decryptions.data?.submitted.length ?? 0;
  // 문턱 방식에서는 필요한 수가 모이면 투표함이 더 받지 않는다
  const enough = threshold && required !== undefined && collected >= required && !decrypted;
  // 확정된 선거 정보에서 이 기기가 다시 계산한 선거 공개키
  const frozenKey = threshold && info?.election ? electionKeyHex(info.election) : null;

  return (
    <VoterShell tone="grouped" as="main">
      <BackLink to="/" />
      <div className="mt-1 flex items-center gap-2">
        {badge && <Pill tone={badge.tone}>{badge.label}</Pill>}
        <span className="text-ink-2 min-w-0 text-[13px] leading-[18px]">{info?.title}</span>
      </div>
      <PageTitle className="mt-2.5">개표 위원</PageTitle>
      <PageLead>
        {threshold
          ? '내가 간직할 비밀은 이 기기에서 만들고, 이 기기에서 암호로 잠근 것만 서버에 맡겨요. 서버는 열어 볼 수 없어요.'
          : '비밀키는 이 기기에서 만들고, 이 기기에서 암호로 잠근 것만 서버에 맡겨요. 서버는 열어 볼 수 없어요.'}
      </PageLead>

      {infoQuery.isError && (
        <Notice tone="negative" className="mt-5">
          {errorMessage(infoQuery.error)}
        </Notice>
      )}
      {info && !me && (
        <Notice tone="warning" className="mt-5">
          이 선거의 개표 위원으로 지정되지 않았어요.
        </Notice>
      )}

      {me && (
        <>
          <Card className="mt-5 flex flex-col gap-3.5">
            <InfoRow label="내 순번">{me.index + 1}번 위원</InfoRow>
            {threshold ? (
              <InfoRow label="키 절차">
                {!beforeFreeze || ceremony.progress.kind === 'complete' ? (
                  <span className="text-positive">끝났어요</span>
                ) : ceremony.progress.kind === 'aborted' ? (
                  <span className="text-negative">무효가 됐어요</span>
                ) : ceremony.progress.kind === 'running' ? (
                  '진행하고 있어요'
                ) : (
                  '아직 시작하지 않았어요'
                )}
              </InfoRow>
            ) : (
              <InfoRow label="공개키">
                {me.keySubmitted ? (
                  <span className="text-positive">제출함</span>
                ) : (
                  '아직 내지 않았어요'
                )}
              </InfoRow>
            )}
            <InfoRow label="부분 복호화">
              {decrypted ? (
                <span className="text-positive">제출함</span>
              ) : beforeFreeze ? (
                '마감 뒤에 내요'
              ) : decryptions.isError ? (
                '투표함에서 확인하지 못했어요'
              ) : decryptions.isPending ? (
                '확인하는 중이에요'
              ) : (
                '아직 내지 않았어요'
              )}
            </InfoRow>
            {modeLine && <InfoRow label="개표">{modeLine}</InfoRow>}
          </Card>
          {threshold && (
            <Notice tone="warning" className="mt-3">
              이 선거는 문턱 방식을 써요. 실험 기능이에요. 위원 몇 명이 키를 잃어도 개표할 수
              있지만, 같은 수의 위원이 짜면 개표 전에 표를 열 수 있어요. 이 절차는 아직 외부 검토를
              받지 않았어요.
            </Notice>
          )}

          <VaultCard
            vault={vault}
            target={escrow}
            importer={
              threshold
                ? ready && !escrow && !decrypted && !finished
                  ? secretImporter
                  : null
                : ready && me.keySubmitted && !escrow && !!info?.election && !decrypted && !finished
                  ? importer
                  : null
            }
            secretFile={threshold}
          />

          {threshold && beforeFreeze && (
            <CeremonyCard ceremony={ceremony} vault={vault} me={me.index} ready={ready} />
          )}
          {threshold && frozenKey && (
            <Card className="mt-3 flex flex-col gap-3.5">
              <span className="text-[17px] leading-6 font-bold">선거 공개키</span>
              <KeyFingerprint value={frozenKey} label="선거 공개키" />
              <span className="text-ink-2 text-[15px] leading-[22px]">
                키 절차에서 다른 위원들과 견준 값과 같아야 해요. 이 값은 확정된 선거 정보에서 이
                기기가 다시 계산한 것이에요. 다르다면 부분 복호화를 내지 말고 관리자에게 알려
                주세요.
              </span>
            </Card>
          )}

          {!threshold && !me.keySubmitted && (
            <Card className="mt-3 flex flex-col gap-3.5">
              <span className="text-[17px] leading-6 font-bold">1. 키 만들기</span>
              {!beforeFreeze ? (
                <Notice tone="warning">선거가 확정된 뒤에는 키를 낼 수 없어요.</Notice>
              ) : !ready ? (
                <span className="text-ink-2 text-[15px] leading-[22px]">
                  먼저 위에서 키 보관을 준비해 주세요.
                </span>
              ) : (
                <>
                  <span className="text-ink-2 text-[15px] leading-[22px]">
                    이 선거의 비밀키를 만들어 보관소에 맡기고, 맡긴 것이 다시 열리는지 확인한 다음
                    공개키를 내요.
                  </span>
                  <UnlockForm
                    need={vault.need({ needPasskey: true })}
                    verb={keygen.stored ? '공개키 다시 제출' : '키 만들고 제출'}
                    busy={keygen.run.isPending}
                    busyLabel="만드는 중"
                    onSubmit={(m) => keygen.run.mutate(m)}
                  />
                  {keygen.run.isError && (
                    <Notice tone="negative">{errorMessage(keygen.run.error)}</Notice>
                  )}
                </>
              )}
            </Card>
          )}
          {!threshold && keygen.run.isSuccess && (
            <>
              <Notice tone="positive" className="mt-3">
                공개키를 냈어요. 비밀키는 보관소에 맡겨 두었고, 다시 열리는 것도 확인했어요.
              </Notice>
              {keygen.canDownload && (
                <div className="mt-1 flex flex-col">
                  <Button size="sm" variant="text" className="self-start" onClick={keygen.download}>
                    파일로도 내려받기
                  </Button>
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    권하지 않아요. 파일은 잠겨 있지 않아서, 가진 사람은 누구나 내 몫을 계산할 수
                    있어요.
                  </span>
                </div>
              )}
            </>
          )}

          {(threshold
            ? !beforeFreeze || ceremony.progress.kind === 'complete'
            : me.keySubmitted) && (
            <Card className="mt-3 flex flex-col gap-3.5">
              <span className="text-[17px] leading-6 font-bold">2. 부분 복호화</span>
              {afterClose && (
                <ForcedTallyNotice
                  forced={info?.forcedTally}
                  status="CLOSED"
                  quorumPct={quorumPctOf(info?.rules)}
                />
              )}
              {beforeFreeze ? (
                <span className="text-ink-2 text-[15px] leading-[22px]">
                  {threshold
                    ? '키 절차를 마쳤어요. 관리자가 선거를 확정하고 투표가 마감되면 여기서 이어서 해요.'
                    : '공개키를 냈어요. 관리자가 선거를 확정하고 투표가 마감되면 여기서 이어서 해요.'}
                </span>
              ) : enough ? (
                <Notice tone="positive">
                  개표에 필요한 {required}명의 몫이 이미 모였어요. 내 몫은 내지 않아도 돼요.
                </Notice>
              ) : decrypted ? (
                <Notice tone="positive">
                  {decrypt.isSuccess
                    ? `표 ${formatNumber(decrypt.data.ballots)}장의 합계에 대한 내 몫을 냈어요.`
                    : '내 몫을 이미 냈어요. 더 할 일은 없어요.'}
                </Notice>
              ) : !afterClose ? (
                <span className="text-ink-2 text-[15px] leading-[22px]">
                  {finished ? '개표가 끝났어요.' : '투표가 마감된 뒤에 할 수 있어요.'}
                </span>
              ) : held ? (
                <>
                  <span className="text-ink-2 text-[15px] leading-[22px]">
                    개표 기준이 있는 선거예요. 투표율이 기준을 넘었는지 먼저 확인해야 부분 복호화를
                    낼 수 있어요. 기준에 못 미쳤다면 선거 관리자가 강제로 개표하기로 했을 때만 표를
                    열어요.
                  </span>
                  <Button size="md" disabled={release.isPending} onClick={() => release.mutate()}>
                    {release.isPending ? '확인하는 중이에요' : '개표 기준 확인'}
                  </Button>
                  {release.isError && (
                    <Notice tone="negative">{errorMessage(release.error)}</Notice>
                  )}
                </>
              ) : threshold && !closing ? (
                <Notice tone="warning">
                  마감 공고를 아직 받지 못했어요. 서버가 투표함에서 마감한 게시판의 기록 수와 끝
                  값을 읽어 오면 여기에 보여요. 잠시 뒤에 이 화면을 새로 고쳐 주세요.
                </Notice>
              ) : (
                <>
                  {threshold && closing && (
                    <>
                      <span className="text-[15px] leading-[22px] font-semibold">마감 공고</span>
                      <div className="flex flex-col gap-2">
                        <InfoRow label="게시판 기록 수">{formatNumber(closing.entries)}건</InfoRow>
                        <InfoRow label="게시판 끝 값">
                          <span className="font-mono">{shortHead(closing.head)}</span>
                        </InfoRow>
                      </div>
                      <span className="text-ink-2 text-[15px] leading-[22px]">
                        내기 전에 이 두 값을 공고된 마감 공고, 그리고 다른 위원의 화면과 견줘
                        주세요. 이 값은 서버가 알려 준 것이에요. 직접 견줘 보지 않으면 서버가
                        나에게만 다른 값을 준 것은 아닌지 알 수 없어요. 내려받은 게시판이 이 값과
                        다르면 앱이 복호화하지 않아요.
                      </span>
                      <span className="text-ink-2 text-[15px] leading-[22px]">
                        개표에 필요한 {required ?? info?.keyMode?.threshold ?? ''}명 중 {collected}
                        명이 냈어요.
                      </span>
                    </>
                  )}
                  <span className="text-ink-2 text-[15px] leading-[22px]">
                    {threshold
                      ? escrow
                        ? '맡겨 둔 비밀을 열면, 게시판을 내려받아 검증한 뒤 합계에 대한 내 몫만 계산해서 투표함에 내요.'
                        : '보관한 비밀 파일을 고르면, 게시판을 내려받아 검증한 뒤 합계에 대한 내 몫만 계산해서 투표함에 내요.'
                      : escrow
                        ? '맡겨 둔 비밀키를 열면, 게시판을 내려받아 검증한 뒤 합계에 대한 내 몫만 계산해서 투표함에 내요.'
                        : '보관한 비밀키 파일을 고르면, 게시판을 내려받아 검증한 뒤 합계에 대한 내 몫만 계산해서 투표함에 내요.'}
                  </span>
                  {escrow && (
                    <UnlockForm
                      need={vault.need()}
                      verb="열고 제출"
                      busy={decrypt.isPending}
                      busyLabel="계산하는 중"
                      onSubmit={(method) => decrypt.mutate({ kind: 'vault', method })}
                    />
                  )}
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    aria-label={threshold ? '비밀 파일' : '비밀키 파일'}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) decrypt.mutate({ kind: 'file', file });
                      e.target.value = '';
                    }}
                  />
                  <Button
                    size={escrow ? 'sm' : 'md'}
                    variant={escrow ? 'text' : 'primary'}
                    className={escrow ? 'self-start' : undefined}
                    disabled={decrypt.isPending}
                    onClick={() => fileInput.current?.click()}
                  >
                    {escrow
                      ? threshold
                        ? '비밀 파일로 제출'
                        : '비밀키 파일로 제출'
                      : decrypt.isPending
                        ? '계산하는 중'
                        : threshold
                          ? '비밀 파일 고르고 제출'
                          : '비밀키 파일 고르고 제출'}
                  </Button>
                  {decrypt.isError && (
                    <Notice tone="negative">{errorMessage(decrypt.error)}</Notice>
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
  export type Props = { id: string };
}
