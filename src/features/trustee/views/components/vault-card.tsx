import { useRef, useState } from 'react';

import {
  Button,
  Card,
  ConfirmDialog,
  InfoRow,
  Notice,
  Skeleton,
  TextArea,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatShort } from '@/common/utils';
import {
  type KeyVault,
  type useEscrowImport,
  inspectPhrase,
  useEscrowCheck,
  usePasskeyChange,
  usePhraseDraft,
  lastPasskeyRefusal,
} from '@/features/trustee/viewmodels';

import { PhraseDraft } from './phrase-draft';
import { UnlockForm } from './unlock-form';

const when = (iso: string | null | undefined) => (iso ? formatShort(iso) : '아직 안 했어요');

/**
 * 키 보관 카드. 계정에 하나뿐인 패스키와 복구 문구의 상태를 보여 주고, 처음 준비·보관 확인·바꾸기를 한다.
 */
/** 패스키를 만들지 못한 까닭을 풀어서 말한다. */
function passkeyRefusalText() {
  return lastPasskeyRefusal() === 'AUTHENTICATOR'
    ? '방금 고른 패스키 저장 위치가 키를 잠그는 데 필요한 값을 주지 않았어요. 다시 만들 때 비밀번호 관리자 확장 프로그램의 창이 먼저 뜨면 닫고, 브라우저 창에서 iCloud 키체인, Google 비밀번호 관리자, Windows Hello 가운데 하나를 골라 주세요. 방금 만들어진 패스키는 쓰이지 않으니 지워도 돼요.'
    : '이 브라우저에서는 패스키로 키를 보관할 수 없어요. 최신 Chrome, Safari, Edge에서 다시 해 보세요.';
}

export function VaultCard({ vault, target, importer, secretFile }: VaultCard.Props) {
  const [setup, setSetup] = useState<{ passkey: boolean } | null>(null);
  const [panel, setPanel] = useState<'check' | 'passkey' | 'phrase' | null>(null);
  const [askPasskey, setAskPasskey] = useState(false);
  const [askPhrase, setAskPhrase] = useState(false);
  const [askReset, setAskReset] = useState(false);
  const [resetText, setResetText] = useState('');
  const [resetState, setResetState] = useState<{
    busy: boolean;
    error: string | null;
    done: boolean;
  }>({
    busy: false,
    error: null,
    done: false,
  });
  const [oldPhrase, setOldPhrase] = useState('');
  const [phraseChanged, setPhraseChanged] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const info = vault.vault;
  const hasPasskey = !!info?.passkey;
  const inUse = (info?.escrows ?? []).some(
    (e) =>
      ![
        'DRAFT',
        'TALLIED',
        'PUBLISHED',
        'CONFIRMED',
        'CLOSED_UNOPENED',
        'CANCELLED',
        'INVALIDATED',
      ].includes(e.status),
  );
  const check = useEscrowCheck(vault, target);
  const passkeyChange = usePasskeyChange(vault);
  const first = usePhraseDraft(async (entropy, o) => setSetup(await vault.init(entropy, o)));
  // 문구를 바꿀 때: 패스키가 있으면 패스키로, 없으면 지금 문구로 확인한다
  const needOld = vault.need({ needPasskey: true });
  const change = usePhraseDraft(async (entropy) => {
    await vault.changePhrase(
      needOld.ready
        ? null
        : hasPasskey
          ? { kind: 'passkey' }
          : { kind: 'phrase', words: oldPhrase },
      entropy,
    );
    setOldPhrase('');
    setPhraseChanged(true);
    setPanel(null);
  });

  if (vault.query.isPending)
    return (
      <Card className="mt-3 flex flex-col gap-3.5" role="status" aria-busy="true">
        <span className="sr-only">키 보관 상태를 불러오는 중이에요</span>
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-full" />
      </Card>
    );
  if (vault.query.isError || !info)
    return (
      <Notice tone="negative" className="mt-3">
        키 보관 상태를 불러오지 못했어요. {errorMessage(vault.query.error)}
      </Notice>
    );

  if (!info.phrase)
    return (
      <Card className="mt-3 flex flex-col gap-3.5">
        <span className="text-[17px] leading-6 font-bold">키 보관 준비</span>
        {!first.words ? (
          <>
            <span className="text-ink-2 text-[15px] leading-[22px]">
              비밀키는 이 기기에서 암호로 잠가 서버에 맡겨요. 잠금은 패스키와 복구 문구로 풀고, 둘
              중 하나만 있으면 돼요. 한 번 준비하면 앞으로 맡는 모든 선거에 같이 써요.
            </span>
            <ol className="text-ink-2 m-0 flex list-decimal flex-col gap-1 pl-5 text-[15px] leading-[22px]">
              <li>복구 문구 24낱말을 안전한 곳에 보관해요.</li>
              <li>보관한 낱말 몇 개를 다시 써서 확인해요.</li>
              <li>이 기기에 패스키를 만들어요.</li>
            </ol>
            <Notice tone="warning" icon={false}>
              패스키와 복구 문구를 둘 다 잃으면 내가 맡은 선거는 개표할 수 없어요.
            </Notice>
            <Button size="md" onClick={() => void first.start()}>
              키 보관 준비하기
            </Button>
          </>
        ) : (
          <PhraseDraft
            draft={first}
            finishLabel="확인하고 패스키 만들기"
            busyLabel="준비하는 중"
            allowSkipPasskey
          />
        )}
      </Card>
    );

  const toggle = (next: typeof panel) => setPanel((p) => (p === next ? null : next));
  return (
    <Card className="mt-3 flex flex-col gap-3.5">
      <span className="text-[17px] leading-6 font-bold">키 보관</span>
      <span className="text-ink-2 text-[15px] leading-[22px]">
        {hasPasskey
          ? '패스키와 복구 문구 중 하나만 있으면 돼요. 둘 다 잃으면 내가 맡은 선거는 개표할 수 없어요.'
          : '이 계정은 복구 문구로만 키를 열어요. 문구를 잃으면 내가 맡은 선거는 개표할 수 없어요.'}
      </span>
      {setup && (
        <Notice tone={setup.passkey ? 'positive' : 'warning'}>
          {setup.passkey
            ? '패스키와 복구 문구를 등록했어요.'
            : `${passkeyRefusalText()} 복구 문구만 등록했으니 꼭 잘 보관해 주세요.`}
        </Notice>
      )}
      <InfoRow label="패스키">
        {info.passkey ? (
          <span className="text-positive">저장함 ({formatShort(info.passkey.setAt)})</span>
        ) : (
          '없어요'
        )}
      </InfoRow>
      <InfoRow label="복구 문구">
        <span className="text-positive">확인함 ({formatShort(info.phrase.setAt)})</span>
      </InfoRow>
      {target && (
        <>
          <InfoRow label="이 선거의 키">
            <span className="text-positive">맡겨 둠</span>
          </InfoRow>
          {hasPasskey && (
            <InfoRow label="패스키로 보관 확인">{when(target.passkeyVerifiedAt)}</InfoRow>
          )}
          <InfoRow label="복구 문구로 보관 확인">{when(target.phraseVerifiedAt)}</InfoRow>
        </>
      )}

      {target && (
        <>
          <Button size="md" variant="secondary" onClick={() => toggle('check')}>
            보관 확인
          </Button>
          {panel === 'check' && (
            <>
              <span className="text-ink-2 text-[15px] leading-[22px]">
                {target.kind === 'threshold'
                  ? '맡겨 둔 비밀을 지금 실제로 열어서 등록된 것과 맞는지 봐요. 투표가 끝나기 전에 미리 해 두면 안심할 수 있어요.'
                  : '맡겨 둔 키를 지금 실제로 열어서 등록된 공개키와 맞는지 봐요. 투표가 끝나기 전에 미리 해 두면 안심할 수 있어요.'}
              </span>
              <UnlockForm
                need={{ ready: false, passkey: hasPasskey, phrase: true }}
                verb="확인"
                busy={check.isPending}
                busyLabel="확인하는 중"
                onSubmit={(m) => check.mutate(m)}
              />
            </>
          )}
          {check.isSuccess && (
            <Notice tone="positive">
              {check.data === 'passkey' ? '패스키' : '복구 문구'}로 열어 보니{' '}
              {target.kind === 'threshold' ? '등록된 비밀과' : '등록된 공개키와'} 맞아요.
            </Notice>
          )}
          {check.isError && <Notice tone="negative">{errorMessage(check.error)}</Notice>}
        </>
      )}

      {importer && (
        <>
          <span className="text-ink-2 text-[15px] leading-[22px]">
            {secretFile
              ? '이 선거의 비밀을 파일로 보관하고 있다면 여기에 맡겨 둘 수 있어요.'
              : '이 선거의 비밀키를 파일로 보관하고 있다면 여기에 맡겨 둘 수 있어요.'}
          </span>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label={secretFile ? '맡길 비밀 파일' : '맡길 비밀키 파일'}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) importer.pick.mutate(file);
              e.target.value = '';
            }}
          />
          {!importer.picked ? (
            <Button size="md" variant="secondary" onClick={() => fileInput.current?.click()}>
              {secretFile ? '비밀 파일 맡기기' : '비밀키 파일 맡기기'}
            </Button>
          ) : (
            <UnlockForm
              need={vault.need({ needPasskey: true })}
              verb="맡기기"
              busy={importer.save.isPending}
              busyLabel="맡기는 중"
              onSubmit={(m) => importer.save.mutate(m)}
            />
          )}
          {importer.pick.isError && (
            <Notice tone="negative">{errorMessage(importer.pick.error)}</Notice>
          )}
          {importer.save.isError && (
            <Notice tone="negative">{errorMessage(importer.save.error)}</Notice>
          )}
        </>
      )}

      {panel === 'passkey' && (
        <UnlockForm
          need={vault.need()}
          verb={hasPasskey ? '확인하고 패스키 바꾸기' : '확인하고 패스키 만들기'}
          busy={passkeyChange.isPending}
          busyLabel="바꾸는 중"
          onSubmit={(m) => passkeyChange.mutate(m, { onSuccess: () => setPanel(null) })}
        />
      )}
      {passkeyChange.isSuccess && (
        <Notice tone={passkeyChange.data ? 'positive' : 'warning'}>
          {passkeyChange.data
            ? '새 패스키를 등록하고, 맡겨 둔 키를 모두 새 패스키로 다시 잠갔어요.'
            : `${passkeyRefusalText()} 바뀐 것은 없어요.`}
        </Notice>
      )}
      {passkeyChange.isError && (
        <Notice tone="negative">{errorMessage(passkeyChange.error)}</Notice>
      )}

      {panel === 'phrase' && (
        <PhraseDraft
          draft={change}
          finishLabel="확인하고 복구 문구 바꾸기"
          busyLabel="바꾸는 중"
          extra={
            !needOld.ready &&
            !hasPasskey && (
              <label className="flex flex-col gap-1.5">
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  지금 쓰는 복구 문구 (낱말 {inspectPhrase(oldPhrase).count}개를 썼어요)
                </span>
                <TextArea
                  rows={4}
                  lang="ko"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="지금 문구의 낱말 24개를 차례대로 띄어 써 주세요"
                  value={oldPhrase}
                  onChange={(e) => setOldPhrase(e.target.value)}
                />
              </label>
            )
          }
        />
      )}
      {phraseChanged && (
        <Notice tone="positive">
          복구 문구를 바꾸고, 맡겨 둔 키를 모두 새 문구로 다시 잠갔어요. 예전 문구는 지워도 돼요.
        </Notice>
      )}

      <div className="flex flex-wrap gap-x-5">
        <Button size="sm" variant="text" onClick={() => setAskPasskey(true)}>
          {hasPasskey ? '패스키 바꾸기' : '패스키 만들기'}
        </Button>
        <Button size="sm" variant="text" onClick={() => setAskPhrase(true)}>
          복구 문구 바꾸기
        </Button>
        <Button
          size="sm"
          variant="text"
          disabled={inUse}
          onClick={() => {
            setResetText('');
            setResetState({ busy: false, error: null, done: false });
            setAskReset(true);
          }}
        >
          처음부터 다시 만들기
        </Button>
      </div>
      {inUse && (
        <p className="text-ink-3 m-0 text-[13px] leading-[19px]">
          아직 개표가 끝나지 않은 선거의 키가 맡겨져 있어서 지금은 처음부터 다시 만들 수 없어요. 그
          선거가 끝나면 할 수 있어요.
        </p>
      )}
      {resetState.error && <Notice tone="negative">{resetState.error}</Notice>}
      <ConfirmDialog
        open={askReset}
        tone="danger"
        title="키 보관을 처음부터 다시 만들까요?"
        description="복구 문구를 잃어버렸고 패스키도 없을 때 쓰는 방법이에요. 패스키 등록과 복구 문구, 맡겨 둔 키를 모두 지워요. 끝난 선거의 키도 함께 지워지고, 초안 선거에 이미 낸 공개키도 거둬지니 새 키를 만들어 다시 내야 해요. 되돌릴 수 없어요."
        confirmLabel={resetState.busy ? '지우는 중' : '모두 지우고 다시 만들기'}
        confirmDisabled={resetText.trim() !== '다시 만들기' || resetState.busy}
        onCancel={() => setAskReset(false)}
        onConfirm={() => {
          setResetState({ busy: true, error: null, done: false });
          vault
            .reset()
            .then(() => {
              setAskReset(false);
              setSetup(null);
              setPanel(null);
              setResetState({ busy: false, error: null, done: true });
            })
            .catch((e: unknown) => {
              setAskReset(false);
              setResetState({
                busy: false,
                error:
                  e instanceof Error ? e.message : '지우지 못했어요. 잠시 뒤에 다시 해 주세요.',
                done: false,
              });
            });
        }}
      >
        <label className="mt-3 block">
          <span className="text-ink-2 text-[13px]">
            계속하려면 “다시 만들기”라고 입력해 주세요.
          </span>
          <input
            className="bg-bg text-ink mt-1.5 h-11 w-full rounded-[10px] border-0 px-3 text-[15px]"
            value={resetText}
            onChange={(e) => setResetText(e.target.value)}
            aria-label="확인 문구"
          />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        open={askPasskey}
        title={hasPasskey ? '패스키를 바꿀까요?' : '패스키를 만들까요?'}
        description={
          hasPasskey
            ? '지금 패스키나 복구 문구로 확인한 다음, 맡겨 둔 키를 모두 새 패스키로 다시 잠가요. 예전 패스키로는 더 열 수 없어요.'
            : '복구 문구로 확인한 다음, 맡겨 둔 키를 모두 패스키로도 잠가요. 패스키는 계정에 하나만 둬요.'
        }
        confirmLabel="계속"
        onCancel={() => setAskPasskey(false)}
        onConfirm={() => {
          setAskPasskey(false);
          passkeyChange.reset();
          setPanel('passkey');
        }}
      />
      <ConfirmDialog
        open={askPhrase}
        title="복구 문구를 바꿀까요?"
        description="새 문구를 보관한 다음, 맡겨 둔 키를 모두 새 문구로 다시 잠가요. 예전 문구로는 더 열 수 없어요."
        confirmLabel="계속"
        onCancel={() => setAskPhrase(false)}
        onConfirm={() => {
          setAskPhrase(false);
          setPhraseChanged(false);
          setPanel('phrase');
          void change.start();
        }}
      />
    </Card>
  );
}

export namespace VaultCard {
  export type Props = {
    vault: KeyVault;
    /** 이 선거에 등록된 공개키의 보관분. 없으면 null */
    target: {
      electionId: string;
      index: number;
      h: string;
      /** 문턱 방식의 비밀이면 'threshold'. 주지 않으면 전원 방식의 비밀키 */
      kind?: 'scalar' | 'threshold';
      passkeyVerifiedAt: string | null;
      phraseVerifiedAt: string | null;
    } | null;
    /** 파일로 보관하던 키를 옮겨 올 수 있을 때만 */
    importer: ReturnType<typeof useEscrowImport> | null;
    /** 옮겨 오는 파일이 문턱 방식의 비밀 파일인지 (문구만 달라진다) */
    secretFile?: boolean;
  };
}
