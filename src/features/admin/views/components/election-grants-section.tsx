import { type FormEvent, useState } from 'react';

import {
  Button,
  Card,
  ConfirmDialog,
  Notice,
  Pill,
  SectionTitle,
  Skeleton,
  TextField,
} from '@/common/components';
import { formatDateTime } from '@/common/utils';
import {
  ELECTION_ROLES,
  type ElectionGrantDraft,
  type GrantItem,
  accessErrorMessage,
  electionRoleDoes,
  electionRoleLabel,
  permissionLabel,
  revokeBlockedHint,
  shortId,
  useElectionGrants,
  useGiveElectionGrant,
  useRevokeGrant,
} from '@/features/admin/viewmodels';

import { ChipSelect } from './setting-row';

const nameOf = (g: GrantItem) => g.user?.name ?? shortId(g.userId);
const whatOf = (g: GrantItem) =>
  g.role ? electionRoleLabel(g.role) : permissionLabel(g.permission ?? '');

/**
 * 이 선거 하나에만 건 권한. 단체 전체에 건 권한은 "권한" 메뉴에서 다룬다.
 * 여기서 받은 사람은 이 선거의 관리 화면만 열 수 있다.
 */
export function ElectionGrantsSection({ id, personal }: ElectionGrantsSection.Props) {
  const grants = useElectionGrants(id);
  const give = useGiveElectionGrant(id);
  const revoke = useRevokeGrant();
  const [draft, setDraft] = useState<ElectionGrantDraft>({ who: '', role: 'ELECTION_ADMIN' });
  const [asking, setAsking] = useState<GrantItem | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    revoke.reset();
    give.mutate(draft, { onSuccess: () => setDraft((d) => ({ ...d, who: '' })) });
  };

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <SectionTitle>이 선거의 권한</SectionTitle>
        <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
          {personal
            ? '이 선거에만 통하는 역할이에요. 투표를 만든 사람은 여기에 나오지 않아도 늘 관리할 수 있어요.'
            : '이 선거에만 통하는 역할이에요. 단체 관리자처럼 단체 전체에 걸린 권한은 여기에 나오지 않고, 권한과 감사 로그 메뉴에서 볼 수 있어요.'}
        </p>
      </div>

      {grants.isError && <Notice tone="negative">{accessErrorMessage(grants.error)}</Notice>}
      {grants.isPending && <Skeleton className="h-5 w-3/5" />}
      {grants.data && grants.data.length === 0 && (
        <span className="text-ink-2 text-sm">이 선거에만 권한을 받은 사람은 아직 없어요.</span>
      )}
      {grants.data && grants.data.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0">
          {grants.data.map((g) => (
            <li
              key={g.id}
              className="border-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3.5 last:border-b-0"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-[15px] font-semibold break-words">
                  {nameOf(g)}
                  {g.user?.studentId && (
                    <span className="text-ink-2 ml-2 text-sm font-medium">{g.user.studentId}</span>
                  )}
                </span>
                {g.expiresAt && (
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    {formatDateTime(g.expiresAt)}까지
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Pill>{whatOf(g)}</Pill>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={revoke.isPending || !!g.revokeBlockedBy}
                  aria-label={`${nameOf(g)} ${whatOf(g)} 회수`}
                  onClick={() => setAsking(g)}
                >
                  회수
                </Button>
              </div>
              {g.revokeBlockedBy && (
                <span className="text-ink-2 w-full text-[13px] leading-[18px]">
                  {revokeBlockedHint(g.revokeBlockedBy)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {revoke.isError && <Notice tone="negative">{accessErrorMessage(revoke.error)}</Notice>}

      <form onSubmit={submit} className="bg-bg flex flex-col gap-3 rounded-xl p-4">
        <span className="text-sm font-semibold">권한 주기</span>
        <div className="flex flex-wrap items-center gap-2.5">
          <TextField
            aria-label="권한을 줄 사람의 학번이나 이메일"
            value={draft.who}
            onChange={(e) => setDraft({ ...draft, who: e.target.value })}
            placeholder="학번 8자리 또는 이메일"
            className="bg-surface min-w-[200px] flex-1"
          />
          <ChipSelect
            aria-label="줄 역할"
            value={draft.role}
            onChange={(e) =>
              setDraft({ ...draft, role: e.target.value as ElectionGrantDraft['role'] })
            }
            className="bg-surface h-12"
          >
            {ELECTION_ROLES.map((role) => (
              <option key={role} value={role}>
                {electionRoleLabel(role)}
              </option>
            ))}
          </ChipSelect>
          <Button type="submit" size="sm" disabled={give.isPending || !draft.who.trim()}>
            {give.isPending ? '찾는 중이에요' : '권한 주기'}
          </Button>
        </div>
        <span className="text-ink-2 text-[13px] leading-[18px]">
          {electionRoleDoes(draft.role)} 한 번 이상 로그인한 사람에게만 줄 수 있고, 준 일과 회수한
          일은 감사 기록에 남아요.
        </span>
        {give.isError && <Notice tone="negative">{accessErrorMessage(give.error)}</Notice>}
        {give.isSuccess && (
          <Notice tone="positive">
            {give.data.name}님에게 {electionRoleLabel(give.data.role)} 역할을 줬어요.
          </Notice>
        )}
      </form>

      <ConfirmDialog
        open={asking !== null}
        title="권한을 회수할까요?"
        description={
          asking
            ? `${nameOf(asking)}님은 이 선거에서 ${whatOf(asking)} 역할로 하던 일을 더 할 수 없게 돼요.`
            : undefined
        }
        confirmLabel="회수하기"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking) {
            give.reset();
            revoke.mutate(asking.id);
          }
          setAsking(null);
        }}
      />
    </Card>
  );
}

export namespace ElectionGrantsSection {
  export type Props = {
    id: string;
    /** 단체 없이 만든 투표인지 */
    personal?: boolean;
  };
}
