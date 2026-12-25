import { Button, Card, CheckBadge, Notice } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { cn } from '@/common/utils';
import { KeyFingerprint, verdictLine } from '@/features/election';
import {
  CEREMONY_STEPS,
  type Ceremony,
  type CeremonyStepId,
  type KeyVault,
} from '@/features/trustee/viewmodels';

import { UnlockForm } from './unlock-form';

const ORDER: CeremonyStepId[] = ['key', 'deal', 'confirm'];

/**
 * 문턱 방식의 키 절차. 세 단계(키 내기, 조각 나누기, 확인)가 어디까지 왔는지와 누구를 기다리는지 보여 주고,
 * 맡겨 둔 비밀을 열면 내 차례의 기록을 만들어 올린다. 끝나면 선거 공개키를 보여 주고 다른 위원과 견주게 한다.
 */
export function CeremonyCard({ ceremony, vault, me, ready }: CeremonyCard.Props) {
  const { progress, turn, view, run, complain, escrow } = ceremony;
  const names = new Map((view?.trustees ?? []).map((t) => [t.index, t.name]));
  const who = (i: number) => {
    const name = names.get(i);
    const label = name ? `${i + 1}번 ${name}` : `${i + 1}번`;
    return i === me ? `${label}(나)` : label;
  };
  const people = (list: number[]) => list.map(who).join(', ');
  const done = progress.kind === 'running' || progress.kind === 'complete' ? progress.done : null;
  const current = progress.kind === 'running' ? ORDER.indexOf(progress.step) : ORDER.length;
  const total = view?.keygen?.n ?? view?.trustees.length ?? 0;

  return (
    <Card className="mt-3 flex flex-col gap-3.5">
      <span className="text-[17px] leading-6 font-bold">1. 키 절차</span>
      <span className="text-ink-2 text-[15px] leading-[22px]">
        위원들이 함께 선거 공개키를 만드는 절차예요. 세 단계이고, 위원 모두가 단계마다 한 번씩 해야
        다음으로 넘어가요. 이 화면을 열어 두면 내 차례가 올 때 이어서 올려요.
      </span>

      {ceremony.query.isError && (
        <Notice tone="negative">{errorMessage(ceremony.query.error)}</Notice>
      )}
      {progress.kind === 'none' && view && (
        <Notice tone="warning">
          아직 키 절차를 시작할 수 없어요. 개표 위원이 개표에 필요한 수({view.threshold ?? 2}명)보다
          적어요. 관리자가 위원을 더 지정하면 시작돼요.
        </Notice>
      )}
      {progress.kind === 'broken' && <Notice tone="negative">{progress.message}</Notice>}

      {done && (
        <ol className="m-0 flex list-none flex-col p-0">
          {CEREMONY_STEPS.map((s, i) => {
            const state = i < current ? 'done' : i === current ? 'current' : 'todo';
            const count = done[s.id].filter(Boolean).length;
            const missing = done[s.id].flatMap((ok, j) => (ok ? [] : [j]));
            return (
              <li
                key={s.id}
                className="border-line flex items-start gap-3.5 border-b py-3.5 first:pt-0 last:border-b-0 last:pb-0"
              >
                {state === 'done' ? (
                  <CheckBadge className="mt-0.5 size-6" />
                ) : (
                  <span
                    className={cn(
                      'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold',
                      state === 'current' ? 'bg-accent text-white' : 'bg-chip text-ink-2',
                    )}
                  >
                    {i + 1}
                  </span>
                )}
                <div className="flex min-w-0 flex-col gap-[5px]">
                  <span
                    className={cn('text-[15px] font-semibold', state === 'todo' && 'text-ink-2')}
                  >
                    {s.label}
                  </span>
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    {state === 'todo'
                      ? s.detail
                      : state === 'done'
                        ? `위원 ${total}명이 모두 마쳤어요.`
                        : `${total}명 중 ${count}명이 마쳤어요. 아직 하지 않은 위원: ${people(missing)}`}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {progress.kind === 'aborted' && (
        <Notice tone="warning">
          이 키 절차는 무효가 됐어요. {progress.verdicts.map((v) => verdictLine(v, who)).join(' ')}{' '}
          어느 쪽이든 이 절차로 만든 키는 쓰지 않아요. 관리자가 키 절차를 다시 시작하면 여기서
          처음부터 다시 해요. 맡겨 둔 비밀은 그대로 써요.
        </Notice>
      )}

      {progress.kind === 'running' && !ready && (
        <span className="text-ink-2 text-[15px] leading-[22px]">
          먼저 위에서 키 보관을 준비해 주세요.
        </span>
      )}
      {progress.kind === 'running' && ready && !ceremony.unlocked && (
        <>
          <span className="text-ink-2 text-[15px] leading-[22px]">
            {escrow
              ? '맡겨 둔 비밀을 열면 내 차례의 기록을 만들어 올려요.'
              : '이 선거에서 내가 간직할 비밀을 이 기기에서 만들어 보관소에 맡기고, 맡긴 것이 다시 열리는지 확인한 다음 첫 기록을 올려요.'}
          </span>
          <UnlockForm
            need={vault.need({ needPasskey: !escrow })}
            verb={escrow ? '비밀 열고 이어서 하기' : '비밀 만들고 시작'}
            busy={run.isPending}
            busyLabel="올리는 중"
            onSubmit={(m) => run.mutate(m)}
          />
        </>
      )}
      {progress.kind === 'running' && turn?.kind === 'post' && (
        <span className="text-ink-2 text-[15px] leading-[22px]">
          {run.isPending
            ? '내 차례의 기록을 올리고 있어요.'
            : '내 차례예요. 기록을 올리지 못했다면 아래에서 다시 해 주세요.'}
        </span>
      )}
      {progress.kind === 'running' && turn?.kind === 'post' && !run.isPending && run.isError && (
        <Button size="md" onClick={() => run.mutate(null)}>
          다시 올리기
        </Button>
      )}
      {progress.kind === 'running' && turn?.kind === 'wait' && (
        <Notice tone="accent">
          내 차례는 마쳤어요. {people(turn.waiting)} 위원이{' '}
          {CEREMONY_STEPS.find((s) => s.id === turn.step)?.label} 단계를 마치기를 기다리고 있어요.
        </Notice>
      )}
      {turn?.kind === 'complain' && progress.kind === 'running' && (
        <>
          <Notice tone="warning">
            {people(turn.against)} 위원이 보낸 조각이 공개된 값과 맞지 않아요. 이대로는 확인할 수
            없어요. 틀린 조각을 받았다고 알리면 누구나 그 사실을 확인할 수 있고, 이 키 절차는 무효가
            돼요. 그 뒤에는 관리자가 절차를 다시 시작해야 해요.
          </Notice>
          <Button
            size="md"
            variant="danger"
            disabled={complain.isPending}
            onClick={() => complain.mutate()}
          >
            {complain.isPending ? '알리는 중이에요' : '틀린 조각을 받았다고 알리기'}
          </Button>
        </>
      )}
      {turn?.kind === 'blocked' && <Notice tone="negative">{turn.message}</Notice>}
      {run.isError && <Notice tone="negative">{errorMessage(run.error)}</Notice>}
      {complain.isError && <Notice tone="negative">{errorMessage(complain.error)}</Notice>}

      {progress.kind === 'complete' && (
        <>
          <Notice tone="positive">
            {turn?.kind === 'done'
              ? '키 절차가 끝났어요. 내 키와 확인이 기록에 들어 있고, 내 몫도 맞아요.'
              : '키 절차가 끝났어요.'}
          </Notice>
          <span className="text-[15px] leading-[22px] font-semibold">선거 공개키</span>
          <KeyFingerprint value={progress.publicKey} label="선거 공개키" />
          <span className="text-ink-2 text-[15px] leading-[22px]">
            이 값을 다른 개표 위원들과 직접 견줘 주세요. 만나서 보거나 전화로 읽어 주면 돼요. 이
            앱이나 서버를 거치지 않는 길이어야 해요. 서버가 위원 자리를 다른 키로 바꿔 놓았다면
            위원마다 보이는 값이 달라요. 모두 같으면 관리자에게 확정해도 된다고 알려 주세요.
            하나라도 다르면 확정하지 말고 키 절차를 다시 시작해야 해요.
          </span>
          {!ceremony.unlocked && ready && escrow && (
            <>
              <span className="text-ink-2 text-[15px] leading-[22px]">
                맡겨 둔 비밀을 열면, 내 키와 확인이 이 기록에 들어 있는지와 내 몫이 맞는지도 이
                기기에서 확인해요.
              </span>
              <UnlockForm
                need={vault.need()}
                verb="내 몫 확인"
                busy={run.isPending}
                busyLabel="확인하는 중"
                onSubmit={(m) => run.mutate(m)}
              />
            </>
          )}
        </>
      )}

      {ceremony.canDownload && (
        <div className="flex flex-col">
          <Button
            size="sm"
            variant="text"
            className="self-start"
            onClick={() => void ceremony.download()}
          >
            비밀을 파일로도 내려받기
          </Button>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            권하지 않아요. 파일은 잠겨 있지 않아서, 가진 사람은 누구나 내 몫을 계산할 수 있어요.
          </span>
        </div>
      )}
    </Card>
  );
}

export namespace CeremonyCard {
  export type Props = {
    ceremony: Ceremony;
    vault: KeyVault;
    /** 내 위원 번호 (0부터) */
    me: number;
    /** 키 보관을 준비했는지 */
    ready: boolean;
  };
}
