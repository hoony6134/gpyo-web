import { useState } from 'react';

import {
  Button,
  Card,
  ConfirmDialog,
  Notice,
  Pill,
  SectionTitle,
  SegmentedControl,
  Skeleton,
  Switch,
  TextField,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime, formatNumber, maskStudentId } from '@/common/utils';
import {
  type ParticipationFilter,
  needsParticipationApproval,
  participationWords,
  useElectionActions,
  useLifecycleAction,
  useParticipation,
  useParticipationExport,
} from '@/features/admin/viewmodels';

import { AdminTable, Td } from './admin-table';
import { Pager, useSettled } from './electorate-section';
import { ReasonForm } from './reason-form';
import { StatTile } from './setting-row';

/**
 * 승인을 받아야 볼 수 있는 선거에서 열람을 요청하는 입력. 다른 관리자가 승인하면 요청한 사람만 24시간 동안 본다.
 * 참여 현황과 명부 없는 선거의 참여자 목록이 같은 승인 규칙을 쓴다.
 */
export function ParticipationAccessRequest({
  id,
  error,
  onRetry,
}: {
  id: string;
  error: unknown;
  onRetry: () => void;
}) {
  const [requesting, setRequesting] = useState(false);
  const request = useLifecycleAction(id);
  const actions = useElectionActions(id, true);
  const waiting = (actions.data ?? []).find(
    (a) => a.kind === 'EXPORT_VOTER_LIST' && a.status === 'PENDING' && a.mine,
  );
  return (
    <>
      <Notice>{errorMessage(error)}</Notice>
      {waiting ? (
        <span className="text-ink-2 text-sm">
          열람 요청이 승인을 기다리고 있어요. 승인이 끝나면 24시간 동안 볼 수 있어요.
        </span>
      ) : requesting ? (
        <ReasonForm
          label="참여 현황을 보려는 이유"
          placeholder="예: 선거 시행세칙에 따른 투표 독려"
          submitLabel="열람 요청하기"
          confirm={{
            title: '참여 현황 열람을 요청할까요?',
            description:
              '다른 관리자가 승인하면 요청한 사람만 24시간 동안 볼 수 있어요. 요청과 승인은 감사 기록에 남아요.',
            confirmLabel: '요청하기',
          }}
          busy={request.isPending}
          error={request.isError ? request.error : undefined}
          onCancel={() => setRequesting(false)}
          onSubmit={(reason) =>
            request.mutate(
              { kind: 'EXPORT_VOTER_LIST', reason },
              { onSuccess: () => setRequesting(false) },
            )
          }
        />
      ) : (
        <div className="flex flex-wrap gap-2.5">
          <Button size="sm" onClick={() => setRequesting(true)}>
            열람 요청하기
          </Button>
          <Button size="sm" variant="secondary" onClick={onRetry}>
            다시 확인하기
          </Button>
        </div>
      )}
    </>
  );
}

/** 투표가 끝난 뒤에만 보기로 한 선거에서, 아직 볼 수 없다는 안내. 눌러도 거절될 단추는 내지 않는다. */
export function ParticipationHeld({ closesAt }: { closesAt: string }) {
  return (
    <Notice>
      투표가 끝난 뒤에만 볼 수 있게 정한 선거예요. {formatDateTime(closesAt)}에 투표가 끝나면 여기서
      볼 수 있어요.
    </Notice>
  );
}

/**
 * 참여 현황: 선거인마다 투표권을 받았는지(기명투표는 투표했는지).
 * 민감한 명단이라 누를 때만 불러오고, 볼 때마다 감사 기록에 남는다. 표의 내용과는 이어지지 않는다.
 * 승인자 수를 정해 둔 선거에서는 열람을 요청하고, 다른 관리자가 승인한 뒤 24시간 동안 본다.
 */
export function ParticipationSection({ id, heldUntil }: ParticipationSection.Props) {
  const [opened, setOpened] = useState(false);
  const [filter, setFilter] = useState<ParticipationFilter>('pending');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [full, setFull] = useState(false);
  const [asking, setAsking] = useState(false);
  const search = useSettled(q.trim());
  const page = useParticipation(id, { filter, q: search, offset }, opened && !heldUntil);
  const exporter = useParticipationExport(id);
  const locked = page.isError && needsParticipationApproval(page.error);
  const data = heldUntil ? undefined : page.data;
  const words = data ? participationWords(data.basis) : null;
  const shown = (studentId: string) => (full ? studentId : maskStudentId(studentId));
  const pick = (next: ParticipationFilter) => {
    setFilter(next);
    setOffset(0);
  };

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>참여 현황</SectionTitle>
        {data && (
          <Pill tone={data.counts.pending ? 'warning' : 'positive'}>
            {data.counts.pending
              ? `아직 ${formatNumber(data.counts.pending)}명`
              : '모두 참여했어요'}
          </Pill>
        )}
      </div>
      <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
        누가 아직 투표하지 않았는지 확인하는 명단이에요. 민감한 정보라서 볼 때마다 누가 어떤
        조건으로 몇 명을 봤는지 감사 기록에 남아요. 누가 무엇을 골랐는지는 여기서도 알 수 없어요.
      </p>

      {heldUntil && <ParticipationHeld closesAt={heldUntil} />}
      {!heldUntil && !opened && (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          onClick={() => setOpened(true)}
        >
          참여 현황 보기
        </Button>
      )}
      {!heldUntil && opened && page.isPending && <Skeleton className="h-5 w-3/5" />}
      {!heldUntil && page.isError && !locked && (
        <Notice tone="negative">{errorMessage(page.error)}</Notice>
      )}

      {!heldUntil && locked && (
        <ParticipationAccessRequest id={id} error={page.error} onRetry={() => page.refetch()} />
      )}

      {data && words && (
        <>
          <div className="grid grid-cols-3 gap-3 max-[520px]:grid-cols-1">
            <StatTile label="선거인" value={`${formatNumber(data.counts.electorate)}명`} />
            <StatTile label={words.done} value={`${formatNumber(data.counts.done)}명`} />
            <StatTile
              label={words.pending}
              value={`${formatNumber(data.counts.pending)}명`}
              tone={data.counts.pending ? 'warning' : 'neutral'}
            />
          </div>
          <span className="text-ink-2 text-[13px] leading-[18px]">{words.note}</span>
          {data.accessUntil && (
            <span className="text-ink-2 text-[13px] leading-[18px]">
              승인받은 열람은 {formatDateTime(data.accessUntil)}까지예요.
            </span>
          )}

          <SegmentedControl
            label="볼 대상"
            value={filter}
            onChange={pick}
            className="self-start"
            options={[
              { value: 'pending', label: words.pendingShort },
              { value: 'done', label: words.doneShort },
              { value: 'all', label: '전체' },
            ]}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TextField
              type="search"
              aria-label="참여 현황에서 찾기"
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
              <Switch checked={full} onChange={setFull} label="참여 현황의 학번 전체 보기" />
            </label>
          </div>

          {data.rows.length === 0 ? (
            <span className="text-ink-2 text-sm">
              {search ? '찾는 사람이 없어요.' : '여기에 해당하는 사람이 없어요.'}
            </span>
          ) : (
            <AdminTable head={['학번', '이름', '분류', '상태']} minWidth={480}>
              {data.rows.map((row) => (
                <tr key={row.studentId}>
                  <Td header className="whitespace-nowrap tabular-nums">
                    {shown(row.studentId)}
                  </Td>
                  <Td className="break-words">{row.name}</Td>
                  <Td>{row.category ?? '—'}</Td>
                  <Td className="whitespace-nowrap">
                    <Pill tone={row.done ? 'positive' : 'neutral'}>
                      {row.done ? words.doneShort : words.pendingShort}
                    </Pill>
                    {row.excluded && (
                      <Pill tone="warning" className="ml-2">
                        제외됨
                      </Pill>
                    )}
                  </Td>
                </tr>
              ))}
            </AdminTable>
          )}
          <Pager offset={data.offset} total={data.total} onChange={setOffset} />

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              size="sm"
              variant="secondary"
              disabled={exporter.isPending}
              onClick={() => setAsking(true)}
            >
              {exporter.isPending ? '내보내는 중이에요' : '이 조건으로 파일 내보내기'}
            </Button>
            {exporter.isSuccess && (
              <span className="text-positive text-sm font-semibold">
                {formatNumber(exporter.data)}명을 파일로 저장했어요.
              </span>
            )}
          </div>
          {exporter.isError && <Notice tone="negative">{errorMessage(exporter.error)}</Notice>}
        </>
      )}

      <ConfirmDialog
        open={asking}
        title="명단을 파일로 내보낼까요?"
        description="이 파일에는 이름과 학번, 참여 여부가 들어 있어요. 투표 독려나 선거 시행세칙에 따른 확인처럼 선거 관리에 필요한 일에만 쓰고, 다른 사람에게 넘기지 말고 선거가 끝나면 지워 주세요. 내보낸 사실은 감사 기록에 남아요."
        confirmLabel="내보내기"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          exporter.mutate(filter);
        }}
      />
    </Card>
  );
}

export namespace ParticipationSection {
  export type Props = {
    id: string;
    /** 투표가 끝난 뒤에만 보기로 했고 아직 투표 중이면 그 종료 시각 */
    heldUntil?: string;
  };
}
