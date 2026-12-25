import { useEffect, useState } from 'react';

import {
  Button,
  Card,
  Notice,
  Pill,
  SectionTitle,
  Skeleton,
  Switch,
  TextField,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatNumber, maskStudentId } from '@/common/utils';
import {
  ELECTORATE_PAGE,
  type ElectorateChangeInput,
  type ElectorateRow,
  useElectorate,
  useElectorateChange,
} from '@/features/admin/viewmodels';

import { AdminTable, Td } from './admin-table';
import { ReasonForm } from './reason-form';

type Mode =
  | { op: 'ADD' }
  | { op: 'UPDATE'; row: ElectorateRow }
  | { op: 'REMOVE'; row: ElectorateRow }
  | { op: 'RETAKE' }
  | { op: 'CLEAR' };

const sourceLabel: Record<ElectorateRow['source'], string> = {
  UPLOAD: '명단',
  MANUAL: '직접 추가',
  APPROVAL: '수동 승인',
};

/** 입력이 멈춘 뒤에만 값이 바뀐다. 명부를 볼 때마다 감사 기록이 남으므로 글자마다 부르지 않는다. */
export function useSettled<T>(value: T, ms = 350): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** 쪽 넘기기: 이전, 다음과 지금 보고 있는 범위 */
export function Pager({ offset, total, onChange }: Pager.Props) {
  if (total <= ELECTORATE_PAGE) return null;
  const last = Math.min(offset + ELECTORATE_PAGE, total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
      <span className="text-ink-2 text-[13px]">
        {formatNumber(total)}명 가운데 {formatNumber(offset + 1)}번째부터 {formatNumber(last)}
        번째까지
      </span>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(offset - ELECTORATE_PAGE, 0))}
        >
          이전
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={last >= total}
          onClick={() => onChange(offset + ELECTORATE_PAGE)}
        >
          다음
        </Button>
      </div>
    </div>
  );
}

export namespace Pager {
  export type Props = { offset: number; total: number; onChange: (offset: number) => void };
}

/**
 * 이 선거의 선거인 명부. 투표가 시작되기 전까지는 사람을 더하고, 고치고, 지우고, 명단에서 다시 가져오거나 전부 비울 수 있다.
 * 투표가 시작된 뒤에는 보기만 한다(추가는 수동 승인으로, 제외는 선거인 제외로).
 */
export function ElectorateSection({ id, title }: ElectorateSection.Props) {
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [full, setFull] = useState(false);
  // 명부는 길어서 접어 두고, 볼 때만 편다
  const [listed, setListed] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [draft, setDraft] = useState({ studentId: '', name: '', category: '' });
  const search = useSettled(q.trim());
  const list = useElectorate(id, { q: search, offset });
  const change = useElectorateChange(id);
  const data = list.data;

  const open = (next: Mode) => {
    change.reset();
    setDraft(
      next.op === 'UPDATE'
        ? { studentId: next.row.studentId, name: next.row.name, category: next.row.category ?? '' }
        : { studentId: '', name: '', category: '' },
    );
    setMode(next);
  };
  const shown = (studentId: string) => (full ? studentId : maskStudentId(studentId));
  const frozen = data ? data.status !== 'DRAFT' : false;
  const need = data?.requiredApprovals ?? 0;

  const inputOf = (m: Mode, reason: string, typed: string): ElectorateChangeInput => {
    const category = draft.category.trim();
    switch (m.op) {
      case 'ADD':
        return {
          op: 'ADD',
          reason,
          studentId: draft.studentId.trim(),
          name: draft.name.trim(),
          category,
        };
      case 'UPDATE':
        return { op: 'UPDATE', reason, entryId: m.row.id, name: draft.name.trim(), category };
      case 'REMOVE':
        return { op: 'REMOVE', reason, entryId: m.row.id };
      case 'RETAKE':
        return { op: 'RETAKE', reason };
      case 'CLEAR':
        return { op: 'CLEAR', reason, title: typed };
    }
  };

  const form = (m: Mode) => {
    const person =
      m.op === 'UPDATE' || m.op === 'REMOVE' ? `${m.row.name} ${shown(m.row.studentId)}` : '';
    const text = {
      ADD: {
        submit: '선거인 추가',
        title: '선거인을 추가할까요?',
        description: `${draft.name.trim()} ${draft.studentId.trim()} 님이 이 선거에서 투표할 수 있게 돼요.`,
      },
      UPDATE: {
        submit: '고친 내용 저장',
        title: '선거인 정보를 고칠까요?',
        description: `${person} 님의 이름과 분류를 바꿔요.`,
      },
      REMOVE: {
        submit: '명부에서 지우기',
        title: '선거인을 지울까요?',
        description: `${person} 님은 이 선거에서 투표할 수 없게 돼요.`,
      },
      RETAKE: {
        submit: '명단에서 다시 가져오기',
        title: '명단에서 다시 가져올까요?',
        description:
          '지정한 명단의 지금 내용으로 명부를 바꿔요. 여기서 직접 더하거나 고친 내용은 사라지고, 수동 승인으로 들어온 사람은 남아요.',
      },
      CLEAR: {
        submit: '명부 비우기',
        title: '선거인 명부를 전부 비울까요?',
        description:
          '선거인이 한 명도 없게 돼요. 명부를 다시 채우기 전에는 투표가 시작되지 않아요.',
      },
    }[m.op];
    const fieldsMissing =
      (m.op === 'ADD' && (!/^\d{8}$/.test(draft.studentId.trim()) || !draft.name.trim())) ||
      (m.op === 'UPDATE' && !draft.name.trim());
    return (
      <ReasonForm
        label={frozen ? '바꾸는 이유' : '바꾸는 이유 (선택)'}
        optional={!frozen}
        blocked={fieldsMissing}
        hint={
          need > 0
            ? `확정한 선거라서 다른 관리자 ${need}명이 승인해야 바뀌어요.`
            : '바꾼 일은 감사 기록에 남아요. 이름과 학번은 기록에 적지 않아요.'
        }
        submitLabel={need > 0 ? '승인 요청하기' : text.submit}
        confirm={{
          title: text.title,
          description: text.description,
          confirmLabel: need > 0 ? '요청하기' : text.submit,
        }}
        typeToConfirm={m.op === 'CLEAR' ? title : undefined}
        busy={change.isPending}
        error={change.isError ? change.error : undefined}
        onCancel={() => setMode(null)}
        onSubmit={(reason, typed) =>
          change.mutate(inputOf(m, reason, typed), { onSuccess: () => setMode(null) })
        }
      >
        {(m.op === 'ADD' || m.op === 'UPDATE') && (
          <div className="flex flex-wrap gap-2.5">
            {m.op === 'ADD' && (
              <TextField
                aria-label="학번"
                inputMode="numeric"
                value={draft.studentId}
                onChange={(e) => setDraft({ ...draft, studentId: e.target.value })}
                placeholder="학번 8자리"
                className="bg-surface min-w-[140px] flex-1"
              />
            )}
            <TextField
              aria-label="이름"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="이름"
              className="bg-surface min-w-[140px] flex-1"
            />
            <TextField
              aria-label="분류"
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              placeholder="분류 (없으면 비워 두세요)"
              className="bg-surface min-w-[140px] flex-1"
            />
          </div>
        )}
        {(m.op === 'REMOVE' || m.op === 'UPDATE') && (
          <span className="text-sm font-semibold break-words">{person}</span>
        )}
      </ReasonForm>
    );
  };

  const done = change.isSuccess ? change.data : null;

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>선거인 명부</SectionTitle>
        {data && (
          <Pill tone={data.snapshot && data.electorate === 0 ? 'warning' : 'neutral'}>
            {data.snapshot ? `${formatNumber(data.electorate)}명` : '확정할 때 정해져요'}
          </Pill>
        )}
      </div>

      {list.isError && <Notice tone="negative">{errorMessage(list.error)}</Notice>}
      {list.isPending && <Skeleton className="h-5 w-3/5" />}

      {data && !data.snapshot && (
        <p className="text-ink-2 m-0 text-sm leading-[21px]">
          확정할 때 지정한 명단에서 명부를 만들어요. 지금 미리 가져와서 사람을 더하거나 뺄 수도
          있어요.
        </p>
      )}
      {data && data.lockedReason !== null && (
        <Notice>
          {data.lockedReason === 'OPENED'
            ? '투표가 시작된 뒤에는 명부를 고칠 수 없어요. 사람을 더하려면 수동 승인으로, 빼려면 선거 진행의 선거인 제외로 해 주세요.'
            : '이미 투표권이 나간 선거라서 명부를 고칠 수 없어요.'}
        </Notice>
      )}
      {data && data.snapshot && data.electorate === 0 && data.status !== 'DRAFT' && (
        <Notice tone="warning">
          명부가 비어 있어요. 선거인이 생기기 전에는 시작 시각이 지나도 투표가 열리지 않아요.
        </Notice>
      )}
      {done && (
        <Notice tone={done.action ? 'accent' : 'positive'}>
          {done.action
            ? `요청을 남겼어요. 다른 관리자 ${done.action.requiredApprovals}명이 승인하면 명부가 바뀌어요.`
            : `명부를 바꿨어요. 지금 선거인은 ${formatNumber(done.electorate ?? 0)}명이에요.`}
        </Notice>
      )}

      {data?.editable && (
        <div className="flex flex-wrap gap-2.5">
          {data.snapshot && (
            <Button size="sm" variant="secondary" onClick={() => open({ op: 'ADD' })}>
              선거인 추가
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => open({ op: 'RETAKE' })}>
            {data.snapshot ? '명단에서 다시 가져오기' : '명단에서 미리 가져오기'}
          </Button>
          {(data.electorate > 0 || !data.snapshot) && (
            <Button size="sm" variant="secondary" onClick={() => open({ op: 'CLEAR' })}>
              {data.snapshot ? '명부 비우기' : '빈 명부로 시작하기'}
            </Button>
          )}
        </div>
      )}
      {mode && mode.op !== 'UPDATE' && mode.op !== 'REMOVE' && form(mode)}

      {data?.snapshot && (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          aria-expanded={listed}
          onClick={() => setListed(!listed)}
        >
          {listed ? '명부 접기' : '명부 보기'}
        </Button>
      )}
      {data?.snapshot && !listed && data.rosterHash && (
        <span className="text-ink-2 text-[13px] leading-[18px] break-all">
          명부 해시 {data.rosterHash}
        </span>
      )}
      {data?.snapshot && listed && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TextField
              type="search"
              aria-label="선거인 찾기"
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
              <Switch checked={full} onChange={setFull} label="학번 전체 보기" />
            </label>
          </div>
          {data.rows.length === 0 ? (
            <span className="text-ink-2 text-sm">
              {search ? '찾는 사람이 명부에 없어요.' : '명부에 아무도 없어요.'}
            </span>
          ) : (
            <AdminTable head={['학번', '이름', '분류', '들어온 길', '']} minWidth={560}>
              {data.rows.map((row) => (
                <tr key={row.id}>
                  <Td header className="whitespace-nowrap tabular-nums">
                    {shown(row.studentId)}
                  </Td>
                  <Td className="break-words">
                    {row.name}
                    {row.excluded && (
                      <Pill tone="warning" className="ml-2">
                        제외됨
                      </Pill>
                    )}
                  </Td>
                  <Td>{row.category ?? '—'}</Td>
                  <Td className="text-ink-2 whitespace-nowrap">{sourceLabel[row.source]}</Td>
                  <Td className="py-2 text-right whitespace-nowrap">
                    {data.editable && (
                      <span className="inline-flex gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`${row.name} 고치기`}
                          onClick={() => open({ op: 'UPDATE', row })}
                        >
                          고치기
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`${row.name} 지우기`}
                          onClick={() => open({ op: 'REMOVE', row })}
                        >
                          지우기
                        </Button>
                      </span>
                    )}
                  </Td>
                </tr>
              ))}
            </AdminTable>
          )}
          {mode && (mode.op === 'UPDATE' || mode.op === 'REMOVE') && form(mode)}
          <Pager offset={data.offset} total={data.total} onChange={setOffset} />
          {data.rosterHash && (
            <span className="text-ink-2 text-[13px] leading-[18px] break-all">
              명부 해시 {data.rosterHash}
            </span>
          )}
        </>
      )}
    </Card>
  );
}

export namespace ElectorateSection {
  export type Props = { id: string; title: string };
}
