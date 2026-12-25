import { type FormEvent, useState } from 'react';

import { Link } from '@tanstack/react-router';

import {
  AdminHeader,
  Button,
  Card,
  ConfirmDialog,
  Notice,
  Pill,
  SectionTitle,
  Spinner,
  TextArea,
  TextField,
  VerifiedBadge,
  buttonClass,
} from '@/common/components';
import { formatNumber, formatShort } from '@/common/utils';
import {
  type GrantItem,
  type MyGrant,
  ORG_NAME_MAX,
  type Org,
  QUOTA_NOTE_MAX,
  type QuotaReviewItem,
  accessErrorMessage,
  accessOf,
  orgNameError,
  quotaReached,
  useDecideQuota,
  useGiveGrant,
  useGrants,
  useMyQuota,
  useOrgs,
  useQuotaInbox,
  useRenameOrg,
  useRevokeGrant,
  useVerifyOrg,
} from '@/features/admin/viewmodels';

import { AdminTable, QuotaRequestPanel, Td } from '../components';

/**
 * 단체: 내가 관리하는 단체의 이름과 관리자, 만들 수 있는 단체 수와 한도 요청.
 * 시스템 관리자에게는 모든 단체의 확인 표시와 한도 요청 심사도 보인다.
 */
export function OrgsPage({ userId, grants }: OrgsPage.Props) {
  const orgs = useOrgs();
  const quota = useMyQuota();
  if (!userId || !grants)
    return (
      <>
        <AdminHeader title="단체" />
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      </>
    );
  const access = accessOf(grants);
  const mine = (orgs.data ?? []).filter((o) => access.managedOrgIds.includes(o.id));
  const q = quota.data;
  return (
    <>
      <AdminHeader
        title="단체"
        actions={
          <Link to="/orgs/new" className={buttonClass({ size: 'sm' })}>
            새 단체 만들기
          </Link>
        }
      />

      <Card tone="admin" as="section" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>만들 수 있는 단체 수</SectionTitle>
          {q && !q.unlimited && (
            <Pill tone={quotaReached(q) ? 'warning' : 'neutral'}>
              {q.quota}개 중 {q.used}개
            </Pill>
          )}
        </div>
        {quota.isError && <Notice tone="negative">{accessErrorMessage(quota.error)}</Notice>}
        {q && (
          <span className="text-ink-2 text-sm leading-5">
            {q.unlimited
              ? `시스템 관리자는 단체 수에 한도가 없어요. 지금까지 ${q.used}개를 만들었어요.`
              : `단체는 ${q.quota}개까지 만들 수 있고, 지금까지 ${q.used}개를 만들었어요. 권한을 내려놓아도 만든 수는 줄지 않아요.`}
          </span>
        )}
        {q && !q.unlimited && <QuotaRequestPanel quota={q} />}
      </Card>

      <Card tone="admin" as="section" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>내가 관리하는 단체</SectionTitle>
          {orgs.data && <span className="text-ink-2 text-sm">{formatNumber(mine.length)}개</span>}
        </div>
        {orgs.isError && <Notice tone="negative">{accessErrorMessage(orgs.error)}</Notice>}
        {orgs.data && mine.length === 0 && (
          <Notice tone="neutral">
            관리하는 단체가 아직 없어요. 새 단체를 만들거나, 단체 관리자에게 권한을 받아 주세요.
          </Notice>
        )}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {mine.map((o) => (
            <OrgItem key={o.id} org={o} userId={userId} />
          ))}
        </ul>
      </Card>

      {access.systemAdmin && <QuotaSection />}
      {access.systemAdmin && <OrgSection />}
    </>
  );
}

export namespace OrgsPage {
  export type Props = { userId: string | undefined; grants: MyGrant[] | undefined };
}

/** 단체 하나: 이름 바꾸기와 관리자 */
function OrgItem({ org, userId }: { org: Org; userId: string }) {
  const rename = useRenameOrg();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(org.name);
  const [asking, setAsking] = useState(false);
  const invalid = orgNameError(name);
  const send = () => rename.mutate({ id: org.id, name }, { onSuccess: () => setEditing(false) });
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (invalid || rename.isPending) return;
    // 확인된 단체는 이름을 바꾸면 확인 표시가 떨어진다. 한 번 더 묻는다.
    if (org.verified && name.trim() !== org.name) setAsking(true);
    else send();
  };
  return (
    <li className="bg-bg flex flex-col gap-4 rounded-[14px] p-4">
      {editing ? (
        <form onSubmit={save} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="flex min-w-[180px] flex-1 flex-col gap-1.5">
              <span className="text-ink-2 text-[13px] font-semibold">단체 이름</span>
              <TextField
                autoFocus
                maxLength={ORG_NAME_MAX}
                aria-label={`${org.name} 새 이름`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bg-surface h-11 rounded-xl"
              />
            </label>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="bg-surface"
                onClick={() => {
                  setEditing(false);
                  setName(org.name);
                  rename.reset();
                }}
              >
                취소
              </Button>
              <Button type="submit" size="sm" disabled={rename.isPending || !!invalid}>
                {rename.isPending ? '바꾸는 중이에요' : '이름 저장'}
              </Button>
            </div>
          </div>
          {invalid && <span className="text-negative text-[13px] font-semibold">{invalid}</span>}
          {org.verified && (
            <span className="text-ink-2 text-[13px] leading-[18px]">
              확인된 단체가 이름을 바꾸면 확인 표시가 떨어져요. 운영진이 다시 확인하면 돌아와요.
            </span>
          )}
          {rename.isError && <Notice tone="negative">{accessErrorMessage(rename.error)}</Notice>}
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0 text-[17px] leading-6 font-bold break-words">
            {org.name}
            {org.verified && <VerifiedBadge className="ml-1" />}
            <span className="text-ink-2 ml-2 text-[13px] font-normal">{org.slug}</span>
          </span>
          <Button
            size="sm"
            variant="secondary"
            className="bg-surface"
            aria-label={`${org.name} 이름 바꾸기`}
            onClick={() => setEditing(true)}
          >
            이름 바꾸기
          </Button>
        </div>
      )}
      <OrgAdmins org={org} userId={userId} />
      <ConfirmDialog
        open={asking}
        title="단체 이름을 바꿀까요?"
        description="확인된 단체가 이름을 바꾸면 확인 표시가 떨어져요. 운영진이 다시 확인하면 돌아와요."
        confirmLabel="이름 바꾸기"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          send();
        }}
      />
    </li>
  );
}

/** 단체 관리자 목록과 추가, 회수. 다른 역할은 권한 화면에서 준다. */
function OrgAdmins({ org, userId }: { org: Org; userId: string }) {
  const scope = { resourceType: 'ORGANIZATION', resourceId: org.id } as const;
  const grants = useGrants(scope);
  const give = useGiveGrant(scope);
  const revoke = useRevokeGrant();
  const [studentId, setStudentId] = useState('');
  const [asking, setAsking] = useState<GrantItem | null>(null);
  const admins = (grants.data ?? []).filter((g) => g.role === 'ORG_ADMIN');
  const add = (e: FormEvent) => {
    e.preventDefault();
    give.mutate(
      { studentId, role: 'ORG_ADMIN', expiresOn: '' },
      { onSuccess: () => setStudentId('') },
    );
  };
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-ink-2 text-[13px] font-semibold">단체 관리자</span>
      {grants.isError && <Notice tone="negative">{accessErrorMessage(grants.error)}</Notice>}
      <ul className="bg-surface m-0 flex list-none flex-col rounded-xl p-0 px-3.5">
        {grants.isPending && <li className="text-ink-2 py-3 text-sm">불러오는 중이에요</li>}
        {grants.data && admins.length === 0 && (
          <li className="text-ink-2 py-3 text-sm">단체 관리자가 없어요.</li>
        )}
        {admins.map((g) => {
          const who = g.user?.name ?? '이름 없음';
          return (
            <li
              key={g.id}
              className="border-line flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b py-2 text-sm last:border-b-0"
            >
              <span className="min-w-0 font-semibold">
                {who}
                {g.userId === userId && <span className="text-ink-2 font-normal"> (나)</span>}
                {g.user?.studentId && (
                  <span className="text-ink-2 ml-1.5 font-normal">{g.user.studentId}</span>
                )}
                {g.expiresAt && (
                  <span className="text-ink-2 ml-1.5 font-normal">
                    {formatShort(g.expiresAt)}까지
                  </span>
                )}
              </span>
              <Button
                size="sm"
                variant="secondary"
                className="h-9 px-3.5 text-sm"
                disabled={revoke.isPending || admins.length <= 1}
                aria-label={`${org.name} 관리자 ${who} 권한 회수`}
                onClick={() => setAsking(g)}
              >
                회수
              </Button>
            </li>
          );
        })}
      </ul>
      {admins.length === 1 && (
        <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
          관리자가 한 명뿐이면 회수할 수 없어요. 다른 관리자를 먼저 추가해 주세요.
        </p>
      )}
      {revoke.isError && <Notice tone="negative">{accessErrorMessage(revoke.error)}</Notice>}
      <ConfirmDialog
        open={asking !== null}
        title={
          asking?.userId === userId
            ? '내 관리자 권한을 내려놓을까요?'
            : `${asking?.user?.name ?? '이름 없음'} 님의 관리자 권한을 회수할까요?`
        }
        description={
          asking?.userId === userId
            ? '다른 관리자가 다시 주기 전에는 이 단체를 관리할 수 없어요.'
            : `${org.name} 단체를 더는 관리할 수 없게 돼요. 회수한 일은 감사 기록에 남아요.`
        }
        confirmLabel={asking?.userId === userId ? '내려놓기' : '회수하기'}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking) revoke.mutate(asking.id);
          setAsking(null);
        }}
      />
      <form onSubmit={add} className="flex flex-wrap items-end gap-2.5">
        <label className="flex min-w-[140px] flex-1 flex-col gap-1.5">
          <span className="text-ink-2 text-[13px] font-semibold">관리자로 더할 사람의 학번</span>
          <TextField
            inputMode="numeric"
            autoComplete="off"
            placeholder="20245001"
            maxLength={8}
            aria-label={`${org.name} 관리자로 더할 사람의 학번`}
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="bg-surface h-11 rounded-xl"
          />
        </label>
        <Button type="submit" size="sm" disabled={give.isPending || !studentId.trim()}>
          {give.isPending ? '더하는 중이에요' : '관리자 더하기'}
        </Button>
      </form>
      {give.isError && <Notice tone="negative">{accessErrorMessage(give.error)}</Notice>}
      {give.isSuccess && (
        <Notice tone="positive">{give.data.name} 님을 단체 관리자로 더했어요.</Notice>
      )}
      <Link
        to="/admin/access"
        className="text-ink-2 self-start text-[13px] font-semibold underline underline-offset-2"
      >
        다른 역할은 권한과 감사 로그 화면에서 줘요
      </Link>
    </div>
  );
}

/** 시스템 관리자만: 단체 수 한도를 늘려 달라는 요청 */
function QuotaSection() {
  const inbox = useQuotaInbox(true);
  const pending = (inbox.data ?? []).filter((r) => r.status === 'PENDING');
  const decided = (inbox.data ?? []).filter((r) => r.status !== 'PENDING');
  return (
    <Card tone="admin" as="section" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>단체 수 한도 요청</SectionTitle>
        {pending.length > 0 && <Pill tone="warning">{formatNumber(pending.length)}건 대기</Pill>}
      </div>
      {inbox.isError && <Notice tone="negative">{accessErrorMessage(inbox.error)}</Notice>}
      {inbox.data && pending.length === 0 && (
        <span className="text-ink-2 text-sm">기다리는 요청이 없어요.</span>
      )}
      {pending.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {pending.map((r) => (
            <QuotaItem key={r.id} item={r} />
          ))}
        </ul>
      )}
      {decided.length > 0 && (
        <>
          <span className="text-ink-2 text-[13px] font-semibold">최근에 처리한 요청</span>
          <ul className="m-0 flex list-none flex-col p-0">
            {decided.map((r) => (
              <li
                key={r.id}
                className="border-line flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b py-3 text-sm last:border-b-0"
              >
                <span className="min-w-0 font-semibold">
                  {r.user.name}
                  <span className="text-ink-2 ml-1.5 font-normal">
                    {r.status === 'APPROVED'
                      ? `${r.granted}개로 늘렸어요`
                      : `${r.requested}개 요청을 돌려보냈어요`}
                  </span>
                </span>
                {r.status === 'APPROVED' ? (
                  <Pill tone="positive">승인</Pill>
                ) : (
                  <Pill tone="negative">반려</Pill>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function QuotaItem({ item }: { item: QuotaReviewItem }) {
  const decide = useDecideQuota();
  const [granted, setGranted] = useState(String(item.requested));
  const [note, setNote] = useState('');
  const n = Number(granted);
  const grantOk = /^\d+$/.test(granted.trim()) && n > item.user.quota && n <= item.requested;
  return (
    <li className="bg-bg flex flex-col gap-3 rounded-[14px] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-[15px] font-semibold">
          {item.user.name}
          {item.user.studentId && (
            <span className="text-ink-2 ml-1.5 text-[13px] font-normal">{item.user.studentId}</span>
          )}
        </span>
        <span className="text-ink-2 text-[13px]">{formatShort(item.createdAt)} 요청</span>
      </div>
      <span className="text-sm leading-5">
        지금 한도는 {item.user.quota}개이고 {item.user.used}개를 만들었어요. {item.requested}개로
        늘려 달라고 했어요.
      </span>
      <p className="bg-surface m-0 rounded-xl px-3.5 py-3 text-sm leading-5 break-words whitespace-pre-wrap">
        {item.reason}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex w-[110px] flex-col gap-1.5">
          <span className="text-ink-2 text-[13px] font-semibold">줄 한도</span>
          <TextField
            inputMode="numeric"
            aria-label={`${item.user.name} 줄 한도`}
            value={granted}
            onChange={(e) => setGranted(e.target.value)}
            className="bg-surface h-11 rounded-xl"
          />
        </label>
        <label className="flex min-w-[180px] flex-1 flex-col gap-1.5">
          <span className="text-ink-2 text-[13px] font-semibold">
            남길 말 (반려하려면 꼭 적어 주세요)
          </span>
          <TextArea
            rows={1}
            maxLength={QUOTA_NOTE_MAX}
            aria-label={`${item.user.name} 남길 말`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="bg-surface min-h-11 rounded-xl py-2.5"
          />
        </label>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            className="bg-surface"
            disabled={decide.isPending || !note.trim()}
            aria-label={`${item.user.name} 한도 요청 반려`}
            onClick={() => decide.mutate({ id: item.id, approve: false, note })}
          >
            반려
          </Button>
          <Button
            size="sm"
            disabled={decide.isPending || !grantOk}
            aria-label={`${item.user.name} 한도 요청 승인`}
            onClick={() => decide.mutate({ id: item.id, approve: true, granted: n, note })}
          >
            승인
          </Button>
        </div>
      </div>
      {!grantOk && (
        <span className="text-negative text-[13px] font-semibold">
          줄 한도는 {item.user.quota}개보다 크고 {item.requested}개 이하여야 해요.
        </span>
      )}
      {decide.isError && <Notice tone="negative">{accessErrorMessage(decide.error)}</Notice>}
    </li>
  );
}

/** 시스템 관리자만: 모든 단체와 "확인된 단체" 표시 */
function OrgSection() {
  const orgs = useOrgs();
  const verify = useVerifyOrg();
  return (
    <Card tone="admin" as="section" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>모든 단체</SectionTitle>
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
