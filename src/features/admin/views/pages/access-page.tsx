import { type FormEvent, useState } from 'react';

import {
  AdminHeader,
  Button,
  Card,
  Notice,
  Pill,
  SectionTitle,
  Spinner,
  TextField,
  VerifiedBadge,
} from '@/common/components';
import { formatNumber, formatShort } from '@/common/utils';
import {
  AUDIT_PAGE_SIZE,
  type Access,
  type AuditEntry,
  type GrantItem,
  type GrantRole,
  type MyGrant,
  accessErrorMessage,
  accessOf,
  auditActionLabel,
  auditDetailText,
  isDenied,
  permissionLabel,
  scopeChoices,
  shortId,
  useAuditCheck,
  useAuditLog,
  useGiveGrant,
  useGrants,
  useOrgs,
  useRevokeGrant,
  useVerifyOrg,
} from '@/features/admin/viewmodels';
import { roleName } from '@/features/auth';
import { useElections } from '@/features/election';

import { AdminTable, ChipSelect, Td } from '../components';

const resourceLabels: Record<string, string> = {
  SYSTEM: '시스템',
  ORGANIZATION: '단체',
  ELECTION_EVENT: '선거 묶음',
  ELECTION: '선거',
  GROUP: '명단',
};

/** 권한 부여·회수, 단체 확인 표시, 감사 로그. 할 수 없는 일은 보여 주지 않는다. */
export function AccessPage({ userId, grants }: AccessPage.Props) {
  if (!userId || !grants)
    return (
      <>
        <AdminHeader title="권한과 감사 로그" />
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      </>
    );
  return <AccessBody userId={userId} access={accessOf(grants)} />;
}

export namespace AccessPage {
  export type Props = { userId: string | undefined; grants: MyGrant[] | undefined };
}

function AccessBody({ userId, access }: { userId: string; access: Access }) {
  const orgs = useOrgs();
  const elections = useElections();
  const choices = scopeChoices(access, orgs.data);
  const [picked, setPicked] = useState('');
  const choice = choices.find((c) => c.key === picked) ?? choices[0];
  const grants = useGrants(choice?.scope);

  // 감사 로그에서 id 대신 보여 줄 이름
  const names = new Map<string, string>([[userId, '나']]);
  for (const g of grants.data ?? [])
    if (g.user && g.userId !== userId) names.set(g.userId, g.user.name);
  const titles = new Map<string, string>();
  for (const o of orgs.data ?? []) titles.set(o.id, o.name);
  for (const e of elections.data ?? []) titles.set(e.id, e.title);

  return (
    <>
      <AdminHeader title="권한과 감사 로그" />

      <Card tone="admin" as="section" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>부여된 권한</SectionTitle>
          {choices.length > 1 && (
            <ChipSelect
              aria-label="권한을 볼 범위"
              value={choice?.key ?? ''}
              onChange={(e) => setPicked(e.target.value)}
              className="max-w-full"
            >
              {choices.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </ChipSelect>
          )}
        </div>
        {!choice ? (
          <Notice tone="neutral">
            권한을 주고 회수하는 일은 단체 관리자가 해요. 필요한 권한이 있으면 단체 관리자에게 말해
            주세요.
          </Notice>
        ) : (
          <>
            {choices.length === 1 && (
              <span className="text-ink-2 text-sm">{choice.label}에 걸린 권한이에요.</span>
            )}
            <GrantTable
              key={choice.key}
              userId={userId}
              items={grants.data}
              loading={grants.isPending}
              error={grants.error}
            />
            <GiveForm key={`give-${choice.key}`} scope={choice.scope} roles={choice.roles} />
            <span className="text-ink-2 text-[13px] leading-[18px]">
              후보자와 선거운동원에게는 관리, 심사, 개표 역할을 주지 말아 주세요. 주고 회수한 일은
              모두 감사 로그에 남아요.
            </span>
          </>
        )}
      </Card>

      {access.systemAdmin && <OrgSection />}

      <AuditSection
        systemAudit={access.systemAudit}
        elections={(elections.data ?? [])
          .filter((e) => e.canManage)
          .map((e) => ({ id: e.id, title: e.title }))}
        names={names}
        titles={titles}
      />
    </>
  );
}

function GrantTable({
  userId,
  items,
  loading,
  error,
}: {
  userId: string;
  items: GrantItem[] | undefined;
  loading: boolean;
  error: unknown;
}) {
  const revoke = useRevokeGrant();
  const ask = (g: GrantItem) => {
    const who = g.userId === userId ? '내' : `${g.user?.name ?? '이 사람'}님의`;
    const what = g.role ? roleName(g.role) : permissionLabel(g.permission ?? '');
    const warn =
      g.userId === userId ? '\n회수하면 이 화면에서 더는 권한을 관리할 수 없을 수 있어요.' : '';
    if (window.confirm(`${who} ${what} 권한을 회수할까요?${warn}`)) revoke.mutate(g.id);
  };
  return (
    <>
      {revoke.isError && <Notice tone="negative">{accessErrorMessage(revoke.error)}</Notice>}
      <AdminTable head={['사람', '역할 또는 권한', '만료', '']} minWidth={520}>
        {loading && (
          <tr>
            <Td className="text-ink-2">불러오는 중이에요.</Td>
            <Td />
            <Td />
            <Td />
          </tr>
        )}
        {!loading && !!error && (
          <tr>
            <td colSpan={4} className="text-negative px-3 py-6 text-sm font-semibold">
              {accessErrorMessage(error)}
            </td>
          </tr>
        )}
        {items?.length === 0 && (
          <tr>
            <td colSpan={4} className="text-ink-2 px-3 py-6 text-sm">
              아직 이 범위에 준 권한이 없어요.
            </td>
          </tr>
        )}
        {items?.map((g) => (
          <tr key={g.id}>
            <Td header>
              {g.user?.name ?? shortId(g.userId)}
              {g.userId === userId && <span className="text-ink-2 ml-1.5 font-normal">(나)</span>}
              {g.user?.studentId && (
                <span className="text-ink-2 block text-[13px] leading-[18px] font-normal">
                  {g.user.studentId}
                </span>
              )}
            </Td>
            <Td>{g.role ? roleName(g.role) : permissionLabel(g.permission ?? '')}</Td>
            <Td className="text-ink-2 whitespace-nowrap">
              {g.expiresAt ? `${formatShort(g.expiresAt)}까지` : '없음'}
            </Td>
            <Td className="text-right">
              <Button
                size="sm"
                variant="secondary"
                className="h-9 px-3.5 text-sm"
                disabled={revoke.isPending}
                aria-label={`${g.user?.name ?? shortId(g.userId)} ${g.role ? roleName(g.role) : permissionLabel(g.permission ?? '')} 회수`}
                onClick={() => ask(g)}
              >
                회수
              </Button>
            </Td>
          </tr>
        ))}
      </AdminTable>
    </>
  );
}

function GiveForm({
  scope,
  roles,
}: {
  scope: Parameters<typeof useGiveGrant>[0];
  roles: GrantRole[];
}) {
  const give = useGiveGrant(scope);
  const [studentId, setStudentId] = useState('');
  const [role, setRole] = useState<GrantRole>(roles[0]);
  const [expiresOn, setExpiresOn] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    give.mutate({ studentId, role, expiresOn }, { onSuccess: () => setStudentId('') });
  };
  return (
    <form onSubmit={submit} className="bg-bg flex flex-col gap-3 rounded-[14px] p-4">
      <span className="text-[15px] font-semibold">권한 주기</span>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[140px] flex-1 flex-col gap-1.5">
          <span className="text-ink-2 text-[13px] font-semibold">학번</span>
          <TextField
            inputMode="numeric"
            autoComplete="off"
            placeholder="20245001"
            maxLength={8}
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="bg-surface h-11 rounded-xl"
          />
        </label>
        <label className="flex min-w-[140px] flex-1 flex-col gap-1.5">
          <span className="text-ink-2 text-[13px] font-semibold">역할</span>
          <ChipSelect
            aria-label="역할"
            value={role}
            onChange={(e) => setRole(e.target.value as GrantRole)}
            className="bg-surface h-11 w-full rounded-xl"
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleName(r)}
              </option>
            ))}
          </ChipSelect>
        </label>
        <label className="flex min-w-[140px] flex-1 flex-col gap-1.5">
          <span className="text-ink-2 text-[13px] font-semibold">만료일 (선택)</span>
          <TextField
            type="date"
            value={expiresOn}
            onChange={(e) => setExpiresOn(e.target.value)}
            className="bg-surface h-11 rounded-xl"
          />
        </label>
        <Button type="submit" size="sm" disabled={give.isPending || !studentId.trim()}>
          {give.isPending ? '주는 중' : '권한 주기'}
        </Button>
      </div>
      <span className="text-ink-2 text-[13px] leading-[18px]">
        한 번 이상 로그인한 사람에게만 줄 수 있어요.
      </span>
      {give.isError && <Notice tone="negative">{accessErrorMessage(give.error)}</Notice>}
      {give.isSuccess && (
        <Notice tone="positive">
          {give.data.name}님에게 {give.data.role ? roleName(give.data.role) : '권한'} 역할을 줬어요.
        </Notice>
      )}
    </form>
  );
}

/** 시스템 관리자만: 모든 단체와 "확인된 단체" 표시 */
function OrgSection() {
  const orgs = useOrgs();
  const verify = useVerifyOrg();
  return (
    <Card tone="admin" as="section" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>단체</SectionTitle>
        {orgs.data && (
          <span className="text-ink-2 text-sm">{formatNumber(orgs.data.length)}개</span>
        )}
      </div>
      <span className="text-ink-2 text-sm leading-5">
        학생회처럼 실제로 확인한 단체에만 표시를 붙여 주세요. 표시는 투표 화면의 단체 이름 옆에
        보여요.
      </span>
      {orgs.isError && <Notice tone="negative">{accessErrorMessage(orgs.error)}</Notice>}
      {verify.isError && <Notice tone="negative">{accessErrorMessage(verify.error)}</Notice>}
      <AdminTable head={['단체', '주소 이름', '상태', '']} minWidth={520}>
        {orgs.data?.map((o) => (
          <tr key={o.id}>
            <Td header>
              {o.name}
              {o.verified && <VerifiedBadge className="ml-1" />}
            </Td>
            <Td className="text-ink-2">{o.slug}</Td>
            <Td>{o.verified ? <Pill tone="accent">확인됨</Pill> : <Pill>확인 전</Pill>}</Td>
            <Td className="text-right">
              <Button
                size="sm"
                variant={o.verified ? 'secondary' : 'primary'}
                className="h-9 px-3.5 text-sm"
                disabled={verify.isPending}
                aria-label={`${o.name} ${o.verified ? '확인 표시 떼기' : '확인 표시 붙이기'}`}
                onClick={() => verify.mutate({ id: o.id, verified: !o.verified })}
              >
                {o.verified ? '표시 떼기' : '확인 표시'}
              </Button>
            </Td>
          </tr>
        ))}
      </AdminTable>
    </Card>
  );
}

function AuditSection({
  systemAudit,
  elections,
  names,
  titles,
}: {
  systemAudit: boolean;
  elections: { id: string; title: string }[];
  names: Map<string, string>;
  titles: Map<string, string>;
}) {
  const [picked, setPicked] = useState('');
  // '' 는 전체 기록. 전체를 볼 수 없으면 관리하는 선거 가운데 하나를 본다.
  const electionId = elections.some((e) => e.id === picked)
    ? picked
    : systemAudit
      ? undefined
      : elections[0]?.id;
  const canRead = systemAudit || !!electionId;
  const log = useAuditLog(electionId, canRead);
  const check = useAuditCheck();
  const rows = log.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>감사 로그</SectionTitle>
        {(elections.length > 1 || (systemAudit && elections.length > 0)) && (
          <ChipSelect
            aria-label="감사 로그를 볼 범위"
            value={electionId ?? ''}
            onChange={(e) => setPicked(e.target.value)}
            className="max-w-full min-w-0"
          >
            {systemAudit && <option value="">전체 기록</option>}
            {elections.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </ChipSelect>
        )}
      </div>
      <span className="text-ink-2 text-sm leading-5">
        관리 화면에서 한 일과 거부된 시도가 모두 남아요. 기록은 앞 줄의 해시로 이어져 있어서
        고치거나 지우면 드러나요. 사람은 이름 대신 내부 번호로 적혀요.
      </span>

      {systemAudit && (
        <div className="bg-bg flex flex-wrap items-center justify-between gap-3 rounded-[14px] p-4">
          <div className="flex min-w-0 flex-1 basis-[220px] flex-col gap-1">
            <span className="text-[15px] font-semibold">기록이 그대로인지 확인하기</span>
            <span className="text-ink-2 text-[13px] leading-[18px]">
              {check.data
                ? check.data.ok
                  ? `${formatNumber(check.data.count)}줄이 모두 이어져 있어요. 마지막 해시 ${check.data.headHash.slice(0, 16)}…`
                  : `${check.data.brokenAtSeq}번째 줄에서 이어지지 않아요. 기록이 바뀌었을 수 있어요.`
                : '처음부터 끝까지 해시를 다시 계산해요.'}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            {check.data &&
              (check.data.ok ? (
                <Pill tone="positive">이상 없음</Pill>
              ) : (
                <Pill tone="negative">어긋남</Pill>
              ))}
            <Button
              size="sm"
              variant="secondary"
              disabled={check.isPending}
              onClick={() => check.mutate()}
            >
              {check.isPending ? '확인하는 중' : '체인 확인'}
            </Button>
          </div>
          {check.isError && (
            <Notice tone="negative" className="basis-full">
              {accessErrorMessage(check.error)}
            </Notice>
          )}
        </div>
      )}

      {!canRead ? (
        <Notice tone="neutral">
          볼 수 있는 기록이 없어요. 선거를 만들면 그 선거의 기록을 여기서 볼 수 있어요.
        </Notice>
      ) : log.isError ? (
        <Notice tone="negative">{accessErrorMessage(log.error)}</Notice>
      ) : (
        <>
          <AdminTable head={['시각', '한 일', '누가', '대상', '내용']} minWidth={760}>
            {log.isPending && (
              <tr>
                <td colSpan={5} className="text-ink-2 px-3 py-6 text-sm">
                  불러오는 중이에요.
                </td>
              </tr>
            )}
            {!log.isPending && rows.length === 0 && (
              <tr>
                <td colSpan={5} className="text-ink-2 px-3 py-6 text-sm">
                  아직 기록이 없어요.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <AuditRow key={r.seq} entry={r} names={names} titles={titles} />
            ))}
          </AdminTable>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-ink-2 text-[13px]">
              최근 것부터 {formatNumber(rows.length)}줄을 보고 있어요.
            </span>
            {log.hasNextPage && (
              <Button
                size="sm"
                variant="secondary"
                disabled={log.isFetchingNextPage}
                onClick={() => void log.fetchNextPage()}
              >
                {log.isFetchingNextPage ? '불러오는 중' : `이전 ${AUDIT_PAGE_SIZE}줄 더 보기`}
              </Button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

function AuditRow({
  entry,
  names,
  titles,
}: {
  entry: AuditEntry;
  names: Map<string, string>;
  titles: Map<string, string>;
}) {
  const kind = resourceLabels[entry.resourceType] ?? entry.resourceType;
  const target = entry.resourceId
    ? (titles.get(entry.resourceId) ?? shortId(entry.resourceId))
    : null;
  return (
    <tr>
      <Td className="text-ink-2 whitespace-nowrap">
        {formatShort(entry.at)}
        <span className="text-ink-3 block text-[12px] leading-4">#{entry.seq}</span>
      </Td>
      <Td header className={isDenied(entry) ? 'text-negative' : undefined}>
        {auditActionLabel(entry.action)}
        <span className="text-ink-3 block text-[12px] leading-4 font-normal">{entry.action}</span>
      </Td>
      <Td className="whitespace-nowrap">
        {entry.actorId ? (names.get(entry.actorId) ?? shortId(entry.actorId)) : '시스템'}
      </Td>
      <Td>
        {target ? (
          <>
            {target}
            <span className="text-ink-3 block text-[12px] leading-4">{kind}</span>
          </>
        ) : (
          kind
        )}
      </Td>
      <Td className="text-ink-2 max-w-[280px] text-[13px] leading-[18px] break-words">
        {auditDetailText(entry.detail)}
      </Td>
    </tr>
  );
}
