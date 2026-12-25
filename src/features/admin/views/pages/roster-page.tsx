import { useRef, useState } from 'react';

import {
  AdminHeader,
  Button,
  Card,
  Notice,
  Pill,
  SectionTitle,
  TextArea,
  TextField,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatNumber, maskStudentId } from '@/common/utils';
import { downloadRejected, useKnownGroups, useMembers } from '@/features/admin/viewmodels';

import { AdminTable, StatTile, Td } from '../components';

const sourceLabel = { UPLOAD: '업로드', MANUAL: '수동 추가', APPROVAL: '수동 승인' } as const;

export function RosterPage({ orgs }: RosterPage.Props) {
  const { groups, create, upload } = useKnownGroups();
  const [groupId, setGroupId] = useState(groups[0]?.id ?? '');
  const [org, setOrg] = useState(orgs[0]?.id ?? '');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const group = groups.find((g) => g.id === groupId) ?? groups[0];
  const current = group?.versions[0];
  const members = useMembers(group?.id, current?.version);
  const result = upload.data;
  const q = query.trim();
  const shown = (members.data?.members ?? []).filter(
    (m) => !q || m.studentId.includes(q) || m.name.includes(q),
  );

  const send = () => {
    if (!group) return;
    upload.mutate(
      { groupId: group.id, file: file ?? undefined, text: paste ?? undefined },
      {
        onSuccess: () => {
          setFile(null);
          setPaste(null);
        },
      },
    );
  };

  return (
    <>
      <AdminHeader
        eyebrow="명단"
        title={group?.name ?? '명단을 만들어 주세요'}
        actions={
          group && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setPaste((p) => (p === null ? '' : null));
                  setFile(null);
                }}
              >
                여러 줄 붙여넣기
              </Button>
              <Button size="sm" onClick={() => fileInput.current?.click()}>
                파일 올리기
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.xls,.xlsx"
                className="sr-only"
                aria-label="명단 파일"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setPaste(null);
                  upload.reset();
                  e.target.value = '';
                }}
              />
            </>
          )
        }
      />

      <div className="flex flex-wrap items-start gap-6 max-[760px]:gap-4">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5 max-[760px]:gap-4">
          {group && (file || paste !== null) && (
            <Card tone="admin" as="section" className="flex flex-col gap-4">
              <SectionTitle>{file ? '올릴 파일' : '붙여 넣을 명단'}</SectionTitle>
              {file ? (
                <span className="text-ink-2 text-sm">
                  {file.name} · {formatNumber(Math.ceil(file.size / 1024))}KB
                </span>
              ) : (
                <TextArea
                  rows={6}
                  value={paste ?? ''}
                  onChange={(e) => setPaste(e.target.value)}
                  aria-label="붙여 넣을 명단"
                  placeholder={'학번, 이름, 메일, 분류\n20245001, 김지스트, gist@gm.gist.ac.kr, G'}
                />
              )}
              <div className="flex flex-wrap items-center gap-2.5">
                <Button size="sm" disabled={upload.isPending} onClick={send}>
                  {upload.isPending ? '올리는 중' : `v${(current?.version ?? 0) + 1}로 저장`}
                </Button>
                <span className="text-ink-2 text-[13px]">csv · xls · xlsx</span>
              </div>
              {upload.isError && <Notice tone="negative">{errorMessage(upload.error)}</Notice>}
            </Card>
          )}

          {result && (
            <Card tone="admin" as="section" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <SectionTitle>올린 명단 확인</SectionTitle>
                <span className="text-ink-2 text-[13px]">v{result.version}로 저장됐어요</span>
              </div>
              <div className="grid grid-cols-4 gap-3 max-[640px]:grid-cols-2">
                <StatTile
                  label="읽은 행"
                  value={formatNumber(result.memberCount + result.rejected.length)}
                />
                <StatTile
                  label="명단에 넣음"
                  value={formatNumber(result.memberCount)}
                  tone="positive"
                />
                <StatTile label="이전 버전 대비" value={result.summary ?? '—'} />
                <StatTile
                  label="빠진 행"
                  value={formatNumber(result.rejected.length)}
                  tone={result.rejected.length ? 'negative' : 'neutral'}
                />
              </div>
              {result.rejected.length > 0 && (
                <>
                  <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                    {result.rejected.map((r) => (
                      <li
                        key={`${r.row}-${r.reason}`}
                        className="flex items-start gap-2.5 text-sm leading-5"
                      >
                        <Pill tone="negative">{r.row}행</Pill>
                        <span className="min-w-0 pt-[3px]">{r.reason}</span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="self-start"
                    onClick={() => downloadRejected(result.rejected)}
                  >
                    빠진 행만 내려받기
                  </Button>
                </>
              )}
              <span className="text-ink-2 text-[13px] leading-[18px] break-all">
                명단 해시 {result.contentHash}
              </span>
            </Card>
          )}

          {group && (
            <Card tone="admin" as="section" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionTitle>
                  선거인 {current ? `${formatNumber(current.memberCount)}명` : ''}{' '}
                  {current && (
                    <span className="text-ink-2 text-[13px] font-medium">
                      현재 버전 v{current.version}
                    </span>
                  )}
                </SectionTitle>
                <TextField
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="학번·이름 검색"
                  aria-label="학번·이름 검색"
                  className="h-10 w-[200px] max-w-full rounded-[10px] text-sm"
                />
              </div>
              {!current ? (
                <span className="text-ink-2 text-sm">아직 올린 명단이 없어요.</span>
              ) : members.isPending ? (
                <span className="text-ink-2 text-sm">불러오는 중이에요.</span>
              ) : members.isError ? (
                <span className="text-negative text-sm font-semibold">
                  {errorMessage(members.error)}
                </span>
              ) : (
                <>
                  <AdminTable head={['학번', '이름', '메일', '분류', '출처']} minWidth={560}>
                    {shown.map((m) => (
                      <tr key={m.studentId}>
                        <Td header>{maskStudentId(m.studentId)}</Td>
                        <Td>{m.name}</Td>
                        <Td>{m.email ?? '—'}</Td>
                        <Td>{m.category ?? '—'}</Td>
                        <Td>{m.source ? sourceLabel[m.source] : '—'}</Td>
                      </tr>
                    ))}
                  </AdminTable>
                  <span className="text-ink-2 text-[13px]">
                    {formatNumber(members.data.total)}명 중 {formatNumber(shown.length)}명 표시
                  </span>
                </>
              )}
            </Card>
          )}
        </div>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-5 max-[760px]:gap-4">
          {group && (
            <Card tone="admin" as="section" className="flex flex-col gap-3.5">
              <SectionTitle>버전</SectionTitle>
              {group.versions.length === 0 && (
                <span className="text-ink-2 text-sm">파일을 올리면 버전이 생겨요.</span>
              )}
              {group.versions.map((v, i) => (
                <div key={v.version} className="flex flex-col gap-1">
                  <span className="flex items-center gap-2 text-[15px] font-semibold">
                    v{v.version} {i === 0 && <Pill tone="accent">현재</Pill>}
                  </span>
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    {formatNumber(v.memberCount)}명{v.summary ? ` · ${v.summary}` : ''}
                  </span>
                </div>
              ))}
              <span className="text-ink-2 text-[13px] leading-[18px]">
                확정된 선거의 명부는 바뀌지 않아요.
              </span>
            </Card>
          )}
          <Card tone="admin" as="section" className="flex flex-col gap-3">
            <SectionTitle>명단 묶음</SectionTitle>
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={g.id === group?.id}
                onClick={() => {
                  setGroupId(g.id);
                  upload.reset();
                }}
                className={
                  g.id === group?.id
                    ? 'bg-accent-soft text-accent-strong h-11 rounded-[10px] border-0 px-3 text-left text-[15px] font-bold'
                    : 'text-ink-soft bg-bg h-11 rounded-[10px] border-0 px-3 text-left text-[15px] font-medium'
                }
              >
                {g.name}
              </button>
            ))}
            {orgs.length !== 1 && (
              <TextField
                value={org}
                onChange={(e) => setOrg(e.target.value)}
                placeholder="단체 ID"
                aria-label="단체 ID"
              />
            )}
            <TextField
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="새 명단 이름 (예: 2026-2 하우스 거주자)"
              aria-label="새 명단 이름"
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={create.isPending || !name.trim() || !org.trim()}
              onClick={() =>
                create.mutate(
                  { org: org.trim(), name: name.trim() },
                  {
                    onSuccess: (g) => {
                      setGroupId(g.id);
                      setName('');
                    },
                  },
                )
              }
            >
              명단 만들기
            </Button>
            {create.isError && <Notice tone="negative">{errorMessage(create.error)}</Notice>}
            <span className="text-ink-2 text-[13px] leading-[18px]">
              이 기기에서 만든 명단만 보여요.
            </span>
          </Card>
        </aside>
      </div>
    </>
  );
}

export namespace RosterPage {
  export type Props = { orgs: { id: string; name: string }[] };
}
