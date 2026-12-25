import { type ReactNode, useState } from 'react';

import { Button, Card, Notice, SectionTitle, TextField } from '@/common/components';
import { dayjs } from '@/common/lib';
import { formatDateTime } from '@/common/utils';
import {
  type ActionInput,
  type ActionKind,
  type AdminStatus,
  type ElectionCan,
  actionKindLabel,
  approversNeeded,
  extensionWindow,
  useElectionActions,
  useLifecycleAction,
} from '@/features/admin/viewmodels';

import { ReasonForm } from './reason-form';

type Step = {
  kind: ActionKind;
  title: string;
  description: ReactNode;
  /** 단추를 누를 수 없는 이유. 없으면 누를 수 있다 */
  blocked?: string;
  reasonLabel: string;
  reasonOptional?: boolean;
  confirm: { title: string; description: string; confirmLabel: string };
};

const localInput = (d: Date) => dayjs(d).format('YYYY-MM-DDTHH:mm');

/** 지금 상태에서 할 수 있는 민감한 일들. 서버(gpyo-api 의 lifecycle.service)의 조건과 같다. */
function stepsOf(status: AdminStatus, can: ElectionCan): Step[] {
  const state = status.status;
  const steps: Step[] = [];
  if (can.earlyClose && state === 'OPEN') {
    steps.push({
      kind: 'EARLY_CLOSE',
      title: '조기 종료',
      description: `그대로 두면 ${formatDateTime(status.closesAt)}에 끝나요.`,
      blocked: status.rules.allowEarlyClose ? undefined : '조기 종료를 허용하지 않은 선거예요.',
      reasonLabel: '일찍 끝내는 이유 (선택)',
      reasonOptional: true,
      confirm: {
        title: '지금 투표를 끝낼까요?',
        description: '끝내면 더는 표를 받지 않고, 되돌릴 수 없어요.',
        confirmLabel: '투표 끝내기',
      },
    });
  }
  if (can.extend && (state === 'OPEN' || state === 'CLOSED')) {
    const window = extensionWindow(status);
    steps.push({
      kind: 'EXTEND',
      title: '투표 기간 연장',
      description: window.allowed
        ? `개표 기준에 못 미쳐서 연장할 수 있어요. 앞으로 ${window.left}번 더 할 수 있고, 한 번에 ${formatDateTime(window.max.toISOString())}까지 늘릴 수 있어요.`
        : window.why,
      blocked: window.allowed ? undefined : window.why,
      reasonLabel: '연장하는 이유',
      confirm: {
        title: '투표 기간을 연장할까요?',
        description: '연장한 사실과 이유는 투표 화면과 결과 공고에 함께 나와요.',
        confirmLabel: '연장하기',
      },
    });
  }
  // 기준에 못 미친 채 마감했을 때만 보여 준다. 미리 보여 주면 기준이 없는 것처럼 읽힌다
  if (can.cancel && state === 'CLOSED' && status.quorumMet === false && !status.forcedTally) {
    steps.push({
      kind: 'FORCE_TALLY',
      title: '강제 개표',
      description:
        '투표율이 개표 기준에 못 미쳤지만 표를 열어요. 기준에 못 미쳤다는 사실과 이유가 결과에 함께 나와요.',
      reasonLabel: '강제로 개표하는 이유',
      confirm: {
        title: '개표 기준에 못 미쳤지만 개표할까요?',
        description:
          '되돌릴 수 없고, 투표 기간도 더 연장할 수 없어요. 적은 이유는 결과 공고에 그대로 나와요.',
        confirmLabel: '강제로 개표하기',
      },
    });
  }
  // 아직 할 수 없는 때에도 보여 주고, 언제 할 수 있는지 알려 준다
  if (can.cancel && (state === 'FROZEN' || state === 'OPEN' || state === 'CLOSED')) {
    steps.push({
      kind: 'CLOSE_UNOPENED',
      title: '미개표 종결',
      description: '표를 끝내 열지 않고 선거를 마쳐요. 개표 기준에 못 미쳤을 때 써요.',
      blocked:
        state === 'CLOSED'
          ? undefined
          : '투표가 끝난 뒤, 개표하기 전에 할 수 있어요. 그 전에 그만두려면 선거 취소를 써 주세요.',
      reasonLabel: '개표하지 않고 끝내는 이유',
      confirm: {
        title: '개표하지 않고 끝낼까요?',
        description: '표는 영영 열 수 없게 되고, 되돌릴 수 없어요. 이유는 공고에 나와요.',
        confirmLabel: '미개표로 끝내기',
      },
    });
  }
  // 초안은 취소하지 않고 진행 현황의 "초안 파기"로 지운다
  if (can.cancel && (state === 'FROZEN' || state === 'OPEN')) {
    steps.push({
      kind: 'CANCEL',
      title: '선거 취소',
      description: '투표가 끝나기 전에만 취소할 수 있어요. 이미 들어온 표는 열지 않아요.',
      reasonLabel: '취소하는 이유',
      confirm: {
        title: '선거를 취소할까요?',
        description: '취소하면 되돌릴 수 없고, 이유는 선거인에게 공고로 보여요.',
        confirmLabel: '선거 취소하기',
      },
    });
  }
  if (can.cancel && ['FROZEN', 'OPEN', 'CLOSED', 'TALLIED', 'PUBLISHED'].includes(state)) {
    steps.push({
      kind: 'INVALIDATE',
      title: '무효 처리',
      description: '개표한 결과를 내리고 선거를 무효로 해요.',
      blocked:
        state === 'TALLIED' || state === 'PUBLISHED'
          ? undefined
          : '개표한 뒤에 할 수 있어요. 개표 전에는 선거 취소나 미개표 종결을 써 주세요.',
      reasonLabel: '무효로 하는 이유',
      confirm: {
        title: '이 선거를 무효로 할까요?',
        description: '공표한 결과가 내려가고, 되돌릴 수 없어요. 이유는 공고에 나와요.',
        confirmLabel: '무효로 처리하기',
      },
    });
  }
  if (can.review && (state === 'FROZEN' || state === 'OPEN')) {
    steps.push({
      kind: 'ROSTER_CHANGE_AFTER_FREEZE',
      title: '선거인 제외',
      description:
        '선거권이 없는 것으로 확인된 사람을 명부에서 제외해요. 이미 투표권을 받았다면 표는 그대로 남고 오차로만 세요.',
      reasonLabel: '제외하는 이유',
      confirm: {
        title: '이 선거인을 제외할까요?',
        description: '제외하면 되돌릴 수 없고, 그 사람은 투표권을 받을 수 없어요.',
        confirmLabel: '제외하기',
      },
    });
  }
  return steps;
}

/**
 * 선거의 진행을 바꾸는 민감한 일: 조기 종료, 연장, 취소, 강제 개표, 미개표 종결, 무효 처리, 선거인 제외.
 * 모두 이유를 받고 한 번 더 물은 뒤 실행한다. 승인자 수를 정해 둔 일은 요청만 남고, 다른 관리자가 승인해야 실행된다.
 */
export function LifecyclePanel({ id, status, can }: LifecyclePanel.Props) {
  const run = useLifecycleAction(id);
  const actions = useElectionActions(id, can.actions);
  const [open, setOpen] = useState<ActionKind | null>(null);
  const [closesAt, setClosesAt] = useState('');
  const [studentId, setStudentId] = useState('');
  const steps = stepsOf(status, can);
  if (steps.length === 0) return null;

  const waiting = new Set(
    (actions.data ?? []).filter((a) => a.status === 'PENDING').map((a) => a.kind),
  );
  const window = extensionWindow(status);
  const start = (kind: ActionKind) => {
    run.reset();
    setStudentId('');
    setClosesAt(kind === 'EXTEND' && window.allowed ? localInput(window.max) : '');
    setOpen(kind);
  };
  const inputOf = (kind: ActionKind, reason: string): ActionInput => {
    if (kind === 'EXTEND') return { kind, reason, closesAt: dayjs(closesAt).toISOString() };
    if (kind === 'ROSTER_CHANGE_AFTER_FREEZE') return { kind, reason, studentId: studentId.trim() };
    if (kind === 'EARLY_CLOSE') return { kind, reason };
    return { kind: kind as 'CANCEL', reason };
  };
  const done = run.isSuccess ? run.data : null;
  const doneKind = run.isSuccess ? run.variables.kind : null;

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-1">
      <SectionTitle>선거 진행</SectionTitle>
      <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
        되돌리기 어려운 일이에요. 이유를 적고 한 번 더 확인한 뒤에 실행하고, 모두 감사 기록에
        남아요.
      </p>
      {done && doneKind && (
        <Notice tone={done.action ? 'accent' : 'positive'}>
          {done.action
            ? `${actionKindLabel(doneKind)} 요청을 남겼어요. 다른 관리자 ${done.action.requiredApprovals}명이 승인하면 실행돼요.`
            : doneKind === 'FORCE_TALLY'
              ? '강제로 개표하기로 했어요. 개표 화면에서 이어서 진행해 주세요.'
              : `${actionKindLabel(doneKind)}을(를) 실행했어요.`}
        </Notice>
      )}
      <ul className="m-0 flex list-none flex-col p-0">
        {steps.map((step) => {
          const need = status.status === 'DRAFT' ? 0 : approversNeeded(status, step.kind);
          const pending = waiting.has(step.kind);
          const extraMissing =
            (step.kind === 'EXTEND' && !closesAt) ||
            (step.kind === 'ROSTER_CHANGE_AFTER_FREEZE' && !/^\d{4,12}$/.test(studentId.trim()));
          return (
            <li
              key={step.kind}
              className="border-line flex flex-col gap-3 border-b py-4 last:border-b-0 last:pb-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                <div className="flex min-w-[200px] flex-1 flex-col gap-1">
                  <span className="text-[15px] font-semibold">{step.title}</span>
                  <span className="text-ink-2 text-[13px] leading-[18px]">{step.description}</span>
                  {need > 0 && !step.blocked && (
                    <span className="text-ink-2 text-[13px] leading-[18px]">
                      {pending
                        ? '승인을 기다리는 요청이 이미 있어요.'
                        : `다른 관리자 ${need}명이 승인해야 실행돼요.`}
                    </span>
                  )}
                </div>
                {open !== step.kind && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!!step.blocked || pending || run.isPending}
                    onClick={() => start(step.kind)}
                  >
                    {step.title}
                  </Button>
                )}
              </div>
              {open === step.kind && (
                <ReasonForm
                  label={step.reasonLabel}
                  optional={step.reasonOptional}
                  blocked={extraMissing}
                  submitLabel={need > 0 ? '승인 요청하기' : step.confirm.confirmLabel}
                  confirm={
                    need > 0
                      ? {
                          title: `${step.title} 요청을 남길까요?`,
                          description: `다른 관리자 ${need}명이 승인하면 실행돼요. 그 전에는 요청을 거둘 수 있어요.`,
                          confirmLabel: '요청하기',
                        }
                      : step.confirm
                  }
                  busy={run.isPending}
                  error={run.isError ? run.error : undefined}
                  onCancel={() => setOpen(null)}
                  onSubmit={(reason) =>
                    run.mutate(inputOf(step.kind, reason), { onSuccess: () => setOpen(null) })
                  }
                >
                  {step.kind === 'EXTEND' && window.allowed && (
                    <label className="flex flex-col gap-1.5 text-sm font-semibold">
                      새 종료 시각
                      <TextField
                        type="datetime-local"
                        value={closesAt}
                        min={localInput(window.min)}
                        max={localInput(window.max)}
                        onChange={(e) => setClosesAt(e.target.value)}
                        className="bg-surface"
                      />
                    </label>
                  )}
                  {step.kind === 'ROSTER_CHANGE_AFTER_FREEZE' && (
                    <label className="flex flex-col gap-1.5 text-sm font-semibold">
                      제외할 사람의 학번
                      <TextField
                        inputMode="numeric"
                        value={studentId}
                        onChange={(e) => setStudentId(e.target.value)}
                        placeholder="학번 8자리"
                        className="bg-surface"
                      />
                    </label>
                  )}
                </ReasonForm>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export namespace LifecyclePanel {
  export type Props = { id: string; status: AdminStatus; can: ElectionCan };
}
