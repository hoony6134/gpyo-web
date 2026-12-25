import { useState } from 'react';

import {
  Button,
  Card,
  Notice,
  Pill,
  SectionTitle,
  SegmentedControl,
  Skeleton,
  Switch,
  TextField,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime, formatNumber, formatPct, maskStudentId } from '@/common/utils';
import {
  type ParticipantCompare,
  type ParticipantFilter,
  type ParticipantRow,
  markBlockedMessage,
  needsParticipationApproval,
  useCompareParticipants,
  useMarkParticipants,
  useParticipants,
  useVersionChoices,
} from '@/features/admin/viewmodels';
import { invalidBallotNote } from '@/features/election';

import { AdminTable, Td } from './admin-table';
import { Pager, useSettled } from './electorate-section';
import { ParticipationAccessRequest, ParticipationHeld } from './participation-section';
import { ReasonForm } from './reason-form';
import { ChipSelect, StatTile } from './setting-row';

type Task = { kind: 'invalid' } | { kind: 'valid' } | { kind: 'compare' };

/** 한 번에 화면에 풀어 보여 주는 대조 결과의 수 */
const COMPARE_PREVIEW = 20;

/**
 * 명부 없는 선거의 참여자. 투표권을 받은 사람(기명투표는 표를 낸 사람)의 학번과 이름을 보고,
 * 마감한 뒤부터 결과를 공표하기 전까지 자격이 없는 사람을 무효로 처리하거나 되돌린다.
 * 무효 처리는 유효 참여 수에서만 빼고 표는 빼지 않는다. 민감한 명단이라 누를 때만 불러오고 볼 때마다 감사 기록에 남는다.
 */
export function ParticipantsSection({ id, orgId, heldUntil }: ParticipantsSection.Props) {
  const [opened, setOpened] = useState(false);
  const [filter, setFilter] = useState<ParticipantFilter>('all');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [full, setFull] = useState(false);
  const [picked, setPicked] = useState<Map<string, ParticipantRow>>(new Map());
  const [task, setTask] = useState<Task | null>(null);
  const [versionId, setVersionId] = useState('');
  const search = useSettled(q.trim());
  const page = useParticipants(id, { filter, q: search, offset }, opened && !heldUntil);
  const mark = useMarkParticipants(id);
  const compare = useCompareParticipants(id);
  const versions = useVersionChoices(opened && task?.kind === 'compare' ? orgId : undefined);
  const locked = page.isError && needsParticipationApproval(page.error);
  const data = heldUntil ? undefined : page.data;
  const shown = (studentId: string) => (full ? studentId : maskStudentId(studentId));
  const need = data?.requiredApprovals ?? 0;
  const done = mark.isSuccess ? mark.data : null;
  const note = invalidBallotNote(data?.basis === 'BALLOT_CAST');

  const pick = (next: ParticipantFilter) => {
    setFilter(next);
    setOffset(0);
  };
  const toggle = (row: ParticipantRow) =>
    setPicked((before) => {
      const next = new Map(before);
      if (next.has(row.id)) next.delete(row.id);
      else next.set(row.id, row);
      return next;
    });
  const start = (next: Task | null) => {
    mark.reset();
    setTask(next);
  };
  const pickedInvalid = [...picked.values()].filter((r) => r.invalid);
  const pickedValid = [...picked.values()].filter((r) => !r.invalid);
  const hint =
    need > 0
      ? `다른 관리자 ${need}명이 승인해야 반영돼요.`
      : '처리한 일은 감사 기록에 남아요. 이름과 학번, 사유는 기록에 적지 않아요.';
  const finish = () => {
    setPicked(new Map());
    setTask(null);
    compare.reset();
  };

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>참여자</SectionTitle>
        {data && (
          <Pill tone={data.counts.invalid ? 'warning' : 'neutral'}>
            {data.counts.invalid
              ? `무효 처리 ${formatNumber(data.counts.invalid)}명`
              : `${formatNumber(data.counts.participants)}명 참여`}
          </Pill>
        )}
      </div>
      <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
        명부 없이 로그인한 모든 사용자가 참여하는 선거예요. 투표가 끝나면 참여한 사람을 살펴보고,
        자격이 없는 사람을 무효로 처리할 수 있어요. 무효로 처리하면 유효 참여 수에서만 빠지고 표는
        그대로 남아요. 민감한 명단이라서 볼 때마다 감사 기록에 남고, 누가 무엇을 골랐는지는 여기서도
        알 수 없어요.
      </p>

      {heldUntil && <ParticipationHeld closesAt={heldUntil} />}
      {!heldUntil && !opened && (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          onClick={() => setOpened(true)}
        >
          참여자 보기
        </Button>
      )}
      {!heldUntil && opened && page.isPending && <Skeleton className="h-5 w-3/5" />}
      {!heldUntil && page.isError && !locked && (
        <Notice tone="negative">{errorMessage(page.error)}</Notice>
      )}
      {!heldUntil && locked && (
        <ParticipationAccessRequest id={id} error={page.error} onRetry={() => page.refetch()} />
      )}

      {data && (
        <>
          <div className="grid grid-cols-3 gap-3 max-[520px]:grid-cols-1">
            <StatTile label="참여" value={`${formatNumber(data.counts.participants)}명`} />
            <StatTile
              label="무효 처리"
              value={`${formatNumber(data.counts.invalid)}명`}
              tone={data.counts.invalid ? 'warning' : 'neutral'}
            />
            <StatTile label="유효 참여" value={`${formatNumber(data.counts.valid)}명`} />
          </div>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            전체 학생 {formatNumber(data.counts.total)}명 가운데 유효 참여는{' '}
            {formatPct(data.counts.total ? (data.counts.valid / data.counts.total) * 100 : 0)}
            예요.{' '}
            {data.basis === 'BALLOT_CAST'
              ? '기명투표라서 표를 낸 사람이 참여자예요.'
              : '투표권을 받은 사람이 참여자예요. 실제로 표를 냈는지는 알 수 없어요.'}
          </span>
          {data.accessUntil && (
            <span className="text-ink-2 text-[13px] leading-[18px]">
              승인받은 열람은 {formatDateTime(data.accessUntil)}까지예요.
            </span>
          )}
          {!data.canMark && <Notice>{markBlockedMessage(data.markBlockedBy)}</Notice>}
          {done && (
            <Notice tone={done.action ? 'accent' : 'positive'}>
              {done.action
                ? `요청을 남겼어요. 다른 관리자 ${done.action.requiredApprovals}명이 승인하면 반영돼요.`
                : `${formatNumber(done.changed ?? 0)}명을 바꿨어요. 지금 무효 처리는 ${formatNumber(done.invalid ?? 0)}명, 유효 참여는 ${formatNumber(done.valid ?? 0)}명이에요.`}
            </Notice>
          )}

          {data.canMark && (
            <div className="flex flex-wrap gap-2.5">
              <Button
                size="sm"
                variant="secondary"
                disabled={pickedValid.length === 0}
                onClick={() => start({ kind: 'invalid' })}
              >
                고른 {formatNumber(pickedValid.length)}명 무효 처리
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={pickedInvalid.length === 0}
                onClick={() => start({ kind: 'valid' })}
              >
                고른 {formatNumber(pickedInvalid.length)}명 되돌리기
              </Button>
              {orgId && (
                <Button size="sm" variant="secondary" onClick={() => start({ kind: 'compare' })}>
                  명단과 대조하기
                </Button>
              )}
            </div>
          )}

          {task?.kind === 'invalid' && (
            <ReasonForm
              label="무효로 처리하는 이유"
              placeholder="예: 휴학 중인 것으로 확인"
              hint={hint}
              submitLabel={need > 0 ? '승인 요청하기' : '무효 처리'}
              confirm={{
                title: `${formatNumber(pickedValid.length)}명을 무효로 처리할까요?`,
                description: `유효 참여 수에서 빠져요. ${note} 결과를 공표하기 전까지는 되돌릴 수 있어요.`,
                confirmLabel: need > 0 ? '요청하기' : '무효 처리',
              }}
              busy={mark.isPending}
              error={mark.isError ? mark.error : undefined}
              onCancel={() => start(null)}
              onSubmit={(reason) =>
                mark.mutate(
                  { entryIds: pickedValid.map((r) => r.id), invalid: true, reason },
                  { onSuccess: finish },
                )
              }
            >
              <PickedNames rows={pickedValid} shown={shown} />
            </ReasonForm>
          )}
          {task?.kind === 'valid' && (
            <ReasonForm
              label="되돌리는 이유 (선택)"
              optional
              hint={hint}
              submitLabel={need > 0 ? '승인 요청하기' : '무효 처리 되돌리기'}
              confirm={{
                title: `${formatNumber(pickedInvalid.length)}명의 무효 처리를 되돌릴까요?`,
                description: '다시 유효 참여 수에 들어가요.',
                confirmLabel: need > 0 ? '요청하기' : '되돌리기',
              }}
              busy={mark.isPending}
              error={mark.isError ? mark.error : undefined}
              onCancel={() => start(null)}
              onSubmit={(reason) =>
                mark.mutate(
                  { entryIds: pickedInvalid.map((r) => r.id), invalid: false, reason },
                  { onSuccess: finish },
                )
              }
            >
              <PickedNames rows={pickedInvalid} shown={shown} />
            </ReasonForm>
          )}
          {task?.kind === 'compare' && (
            <div className="bg-bg flex flex-col gap-3 rounded-xl p-4">
              <span className="text-sm font-semibold">명단과 대조하기</span>
              <span className="text-ink-2 text-[13px] leading-[18px]">
                재학생 명단처럼 자격이 있는 사람의 명단을 고르면, 그 명단에 없는 참여자를 찾아 줘요.
                찾기만 하고 아무것도 바꾸지 않아요. 명단은 명단 메뉴에서 올릴 수 있어요.
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <ChipSelect
                  aria-label="대조할 명단"
                  value={versionId}
                  onChange={(e) => {
                    setVersionId(e.target.value);
                    compare.reset();
                  }}
                  className="bg-surface h-12 min-w-[200px] flex-1"
                  disabled={versions.choices.length === 0}
                >
                  <option value="">
                    {versions.choices.length > 0
                      ? '명단을 골라 주세요'
                      : versions.isPending
                        ? '불러오는 중이에요'
                        : '올려 둔 명단이 없어요'}
                  </option>
                  {versions.choices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.groupName} v{v.version} ({formatNumber(v.memberCount)}명)
                    </option>
                  ))}
                </ChipSelect>
                <Button
                  size="sm"
                  disabled={!versionId || compare.isPending}
                  onClick={() => compare.mutate({ groupVersionId: versionId })}
                >
                  {compare.isPending ? '대조하는 중이에요' : '대조하기'}
                </Button>
                <Button size="sm" variant="secondary" onClick={finish}>
                  그만두기
                </Button>
              </div>
              {versions.error && <Notice tone="negative">{errorMessage(versions.error)}</Notice>}
              {compare.isError && <Notice tone="negative">{errorMessage(compare.error)}</Notice>}
              {compare.data && (
                <CompareResult
                  result={compare.data}
                  shown={shown}
                  hint={hint}
                  note={note}
                  need={need}
                  busy={mark.isPending}
                  error={mark.isError ? mark.error : undefined}
                  onCancel={finish}
                  onSubmit={(entryIds, reason) =>
                    mark.mutate(
                      {
                        entryIds,
                        invalid: true,
                        reason,
                        groupVersionId: compare.data.groupVersionId,
                      },
                      { onSuccess: finish },
                    )
                  }
                />
              )}
            </div>
          )}

          <SegmentedControl
            label="볼 대상"
            value={filter}
            onChange={pick}
            className="self-start"
            options={[
              { value: 'all', label: '전체' },
              { value: 'valid', label: '유효' },
              { value: 'invalid', label: '무효 처리' },
            ]}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TextField
              type="search"
              aria-label="참여자 찾기"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setOffset(0);
              }}
              placeholder="학번이나 이름으로 찾기"
              className="bg-bg h-11 min-w-[200px] flex-1"
            />
            <label className="flex items-center gap-2.5 text-sm font-semibold">
              학번 전체 보기
              <Switch checked={full} onChange={setFull} label="참여자의 학번 전체 보기" />
            </label>
          </div>

          {data.rows.length === 0 ? (
            <span className="text-ink-2 text-sm">
              {search ? '찾는 사람이 없어요.' : '여기에 해당하는 사람이 없어요.'}
            </span>
          ) : (
            <AdminTable
              head={[...(data.canMark ? ['고르기'] : []), '학번', '이름', '상태']}
              minWidth={420}
            >
              {data.rows.map((row) => (
                <tr key={row.id}>
                  {data.canMark && (
                    <Td className="w-12 py-2">
                      <input
                        type="checkbox"
                        aria-label={`${row.name} 고르기`}
                        checked={picked.has(row.id)}
                        onChange={() => toggle(row)}
                        className="accent-accent size-5"
                      />
                    </Td>
                  )}
                  <Td header className="whitespace-nowrap tabular-nums">
                    {shown(row.studentId)}
                  </Td>
                  <Td className="break-words">{row.name}</Td>
                  <Td>
                    {row.invalid ? (
                      <span className="flex flex-col items-start gap-1">
                        <Pill tone="warning">무효 처리</Pill>
                        {row.invalidReason && (
                          <span className="text-ink-2 text-[13px] leading-[18px] break-words">
                            {row.invalidReason}
                          </span>
                        )}
                      </span>
                    ) : (
                      <Pill tone="positive">유효</Pill>
                    )}
                  </Td>
                </tr>
              ))}
            </AdminTable>
          )}
          <Pager offset={data.offset} total={data.total} onChange={setOffset} />
        </>
      )}
    </Card>
  );
}

function PickedNames({
  rows,
  shown,
}: {
  rows: Pick<ParticipantRow, 'id' | 'studentId' | 'name'>[];
  shown: (studentId: string) => string;
}) {
  const head = rows.slice(0, COMPARE_PREVIEW);
  return (
    <span className="text-sm font-semibold break-words">
      {head.map((r) => `${r.name} ${shown(r.studentId)}`).join(', ')}
      {rows.length > head.length ? ` 외 ${formatNumber(rows.length - head.length)}명` : ''}
    </span>
  );
}

/** 명단과 대조한 결과와, 명단에 없는 사람을 한꺼번에 무효로 처리하는 입력 */
function CompareResult({
  result,
  shown,
  hint,
  note,
  need,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  result: ParticipantCompare;
  shown: (studentId: string) => string;
  hint: string;
  note: string;
  need: number;
  busy: boolean;
  error?: unknown;
  onSubmit: (entryIds: string[], reason: string) => void;
  onCancel: () => void;
}) {
  const targets = result.rows.filter((r) => !r.invalid);
  return (
    <>
      <Notice tone={result.missing ? 'warning' : 'positive'} icon={false}>
        {result.rosterLabel} 명단({formatNumber(result.rosterMembers)}명)과 견줬어요. 참여자{' '}
        {formatNumber(result.participants)}명 가운데 명단에 있는 사람은{' '}
        {formatNumber(result.matched)}명, 없는 사람은 {formatNumber(result.missing)}명이에요.
        {result.alreadyInvalid > 0
          ? ` 그중 ${formatNumber(result.alreadyInvalid)}명은 이미 무효로 처리했어요.`
          : ''}
        {result.truncated
          ? ` 너무 많아서 앞의 ${formatNumber(result.rows.length)}명만 가져왔어요.`
          : ''}
      </Notice>
      {targets.length > 0 && (
        <ReasonForm
          label="무효로 처리하는 이유"
          placeholder={`예: ${result.rosterLabel} 명단에 없음`}
          hint={`학번이 명단에 없는 사람이에요. 명단이 맞는지 확인한 뒤에 처리해 주세요. ${hint}`}
          submitLabel={
            need > 0 ? '승인 요청하기' : `명단에 없는 ${formatNumber(targets.length)}명 무효 처리`
          }
          confirm={{
            title: `${formatNumber(targets.length)}명을 무효로 처리할까요?`,
            description: `${result.rosterLabel} 명단에 없는 참여자예요. 유효 참여 수에서 빠져요. ${note} 결과를 공표하기 전까지는 되돌릴 수 있어요.`,
            confirmLabel: need > 0 ? '요청하기' : '무효 처리',
          }}
          busy={busy}
          error={error}
          onCancel={onCancel}
          onSubmit={(reason) =>
            onSubmit(
              targets.map((r) => r.id),
              reason,
            )
          }
        >
          <PickedNames rows={targets} shown={shown} />
        </ReasonForm>
      )}
    </>
  );
}

export namespace ParticipantsSection {
  export type Props = {
    id: string;
    /** 선거를 연 단체. 알면 그 단체의 명단과 대조할 수 있다 */
    orgId?: string;
    /** 투표가 끝난 뒤에만 보기로 했고 아직 투표 중이면 그 종료 시각 */
    heldUntil?: string;
  };
}
