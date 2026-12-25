import { useEffect, useRef, useState } from 'react';

import {
  AdminHeader,
  Button,
  Card,
  Notice,
  Pill,
  SectionTitle,
  Skeleton,
  Switch,
  TextArea,
  TextField,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatNumber, formatShort, maskStudentId } from '@/common/utils';
import {
  type GroupDeleteResult,
  type RosterDraft,
  type TemplateChoice,
  categoryLine,
  cleanGroupName,
  downloadRejected,
  emailClearedNotice,
  groupNameError,
  hasEmail,
  rejectedMessage,
  rejectedWhere,
  templateLabel,
  uploadErrorMessage,
  useCreateGroup,
  useGroupVersions,
  useGroups,
  useHouseImport,
  useManagedOrgs,
  useMembers,
  useRosterUpload,
} from '@/features/admin/viewmodels';

import {
  AdminTable,
  ChipSelect,
  HouseImportCard,
  RosterCrumbs,
  RosterManage,
  StatTile,
  Td,
  TemplatePicker,
} from '../components';

/** 명단이 오기 전에 표 자리를 잡아 둔다. */
function TableSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only">불러오는 중이에요</span>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}

export function RosterPage({ orgIds }: RosterPage.Props) {
  const orgs = useManagedOrgs(orgIds);
  const [pickedOrg, setPickedOrg] = useState('');
  const org = orgs.find((o) => o.id === pickedOrg)?.id ?? orgs[0]?.id;
  const groups = useGroups(org);
  const [pickedGroup, setPickedGroup] = useState('');
  const group = groups.data?.find((g) => g.id === pickedGroup) ?? groups.data?.[0];
  const versions = useGroupVersions(group?.id);
  const current = versions.data?.[0];
  const createGroup = useCreateGroup(org);
  const upload = useRosterUpload(group?.id);
  const house = useHouseImport();

  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // 입력을 멈춘 뒤에 서버에 묻는다. 검색은 명단 전체에서 한다.
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(id);
  }, [query]);
  const members = useMembers(group?.id, current?.version, page, search);
  // 양식: 처음에는 서버가 머리글을 보고 고르게 두고, 미리 보기가 알려 준 양식으로 맞춘다
  const [template, setTemplate] = useState<TemplateChoice>('auto');
  const [detected, setDetected] = useState(false);
  // 학번은 그대로 보여 주고, 화면을 함께 볼 때만 가린다. 새로 고치면 다시 보인다.
  const [masked, setMasked] = useState(false);
  const [removed, setRemoved] = useState<{ name: string; result: GroupDeleteResult } | null>(null);
  // 하우스 사이트에서 가져오기 안내를 펼쳤는가
  const [houseOpen, setHouseOpen] = useState(false);
  // 하우스 사이트 연동은 하우스 단체만 쓰므로, 이름에 '하우스'가 든 단체에서만 메뉴를 보여 준다(서버 제한은 아니다)
  const houseOrg = !!orgs.find((o) => o.id === org)?.name.includes('하우스');
  const fileInput = useRef<HTMLInputElement>(null);

  const draft: RosterDraft | null = file ? { file } : paste !== null ? { text: paste } : null;
  const fromHouse = house.state.step === 'ready' ? house.state.data : null;
  const preview = upload.preview.data;
  const saved = upload.save.data;
  const result = saved ?? preview;
  const busy = upload.preview.isPending || upload.save.isPending;
  const shown = members.data?.items ?? [];
  const pages = members.data
    ? Math.max(Math.ceil(members.data.total / members.data.pageSize), 1)
    : 1;
  const withEmail = hasEmail(members.data?.items ?? []);
  const nameInvalid = groupNameError(
    name,
    (groups.data ?? []).map((g) => g.name),
  );
  const previewError = upload.preview.error;
  const categories = result ? categoryLine(result.categories) : null;
  const emailCleared = result ? emailClearedNotice(result.changes) : null;

  const clearDraft = () => {
    setFile(null);
    setPaste(null);
    setTemplate('auto');
    setDetected(false);
    setHouseOpen(false);
    house.reset();
    upload.reset();
  };
  const pickGroup = (id: string) => {
    setPickedGroup(id);
    setRemoved(null);
    clearDraft();
  };

  return (
    <>
      <AdminHeader
        eyebrow={
          <RosterCrumbs
            levels={[
              {
                label: '단체',
                value: org,
                options: orgs.map((o) => ({ id: o.id, name: o.name })),
                onPick: (id) => {
                  setPickedOrg(id);
                  pickGroup('');
                },
              },
              {
                label: '명단',
                value: group?.id,
                options: (groups.data ?? []).map((g) => ({ id: g.id, name: g.name })),
                onPick: pickGroup,
              },
            ]}
          />
        }
        title={group?.name ?? '명단을 만들어 주세요'}
        actions={
          group && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const next = paste === null ? '' : null;
                  clearDraft();
                  setPaste(next);
                }}
              >
                여러 줄 붙여넣기
              </Button>
              <Button size="sm" onClick={() => fileInput.current?.click()}>
                파일 올리기
              </Button>
              {houseOrg && (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-expanded={houseOpen}
                  onClick={() => {
                    const next = !houseOpen;
                    clearDraft();
                    setHouseOpen(next);
                  }}
                >
                  하우스 사이트에서 가져오기
                </Button>
              )}
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.xls,.xlsx"
                className="sr-only"
                aria-label="명단 파일"
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  clearDraft();
                  setFile(picked);
                  e.target.value = '';
                }}
              />
            </>
          )
        }
      />
      {orgIds.length === 0 && <Notice tone="warning">명단을 관리할 수 있는 단체가 없어요.</Notice>}
      {groups.isError && <Notice tone="negative">{errorMessage(groups.error)}</Notice>}

      <div className="flex flex-wrap items-start gap-6 max-[760px]:gap-4">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5 max-[760px]:gap-4">
          {group && houseOpen && !saved && (
            <HouseImportCard
              state={house.state}
              previewing={upload.preview.isPending}
              saving={upload.save.isPending}
              previewed={!!preview}
              nextVersion={(current?.version ?? 0) + 1}
              error={
                upload.preview.isError
                  ? errorMessage(previewError)
                  : upload.save.isError
                    ? errorMessage(upload.save.error)
                    : null
              }
              onStart={() => {
                upload.reset();
                // 받아 오면 곧바로 미리 보기까지 간다. 저장은 관리자가 확인한 뒤에 누른다.
                house.start((data) =>
                  upload.preview.mutate({ draft: { rows: data.rows }, template: 'standard' }),
                );
              }}
              onPreview={(data) =>
                upload.preview.mutate({ draft: { rows: data.rows }, template: 'standard' })
              }
              onSave={(data) =>
                upload.save.mutate({ draft: { rows: data.rows }, template: 'standard' })
              }
              onCancel={clearDraft}
            />
          )}
          {group && draft && !saved && (
            <Card tone="admin" as="section" className="flex flex-col gap-4">
              <SectionTitle>{file ? '올릴 파일' : '붙여 넣을 명단'}</SectionTitle>
              <TemplatePicker
                value={template}
                disabled={busy}
                onChange={(next) => {
                  setTemplate(next);
                  setDetected(false);
                  upload.reset();
                }}
              />
              {file ? (
                <span className="text-ink-2 text-sm break-all">
                  {file.name}, {formatNumber(Math.ceil(file.size / 1024))}KB
                </span>
              ) : (
                <>
                  <TextArea
                    rows={6}
                    value={paste ?? ''}
                    onChange={(e) => {
                      setPaste(e.target.value);
                      upload.reset();
                    }}
                    aria-label="붙여 넣을 명단"
                    placeholder={
                      template === 'housing'
                        ? '엑셀에서 머리글 행부터 복사해 붙여 넣어 주세요'
                        : '학번, 이름\n20245001, 김지스트'
                    }
                  />
                  <span className="text-ink-2 text-[13px] leading-[19px]">
                    {template === 'housing'
                      ? '호실배정표를 엑셀에서 머리글 행(동, 호실, 거주현황)까지 함께 복사해 붙여 넣어 주세요.'
                      : '한 줄에 한 명씩 학번, 이름 순서로 적어 주세요. 분류가 있으면 이름 뒤에 적어요. 메일은 적지 않아도 돼요.'}
                  </span>
                </>
              )}
              <div className="flex flex-wrap items-center gap-2.5">
                {!preview ? (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      upload.preview.mutate(
                        { draft, template },
                        {
                          onSuccess: (r) => {
                            if (template !== 'auto') return;
                            setTemplate(r.template);
                            setDetected(true);
                          },
                        },
                      )
                    }
                  >
                    {upload.preview.isPending ? '확인하는 중' : '미리 보기'}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => upload.save.mutate({ draft, template })}
                  >
                    {upload.save.isPending
                      ? '저장하는 중'
                      : `v${(current?.version ?? 0) + 1}로 저장`}
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={busy} onClick={clearDraft}>
                  취소
                </Button>
                <span className="text-ink-2 text-[13px]">
                  {preview
                    ? '아직 저장하지 않았어요.'
                    : file
                      ? 'csv, xls, xlsx 파일을 읽을 수 있어요.'
                      : ''}
                </span>
              </div>
              {detected && preview && (
                <span className="text-ink-2 text-[13px] leading-[19px]">
                  머리글을 보고 '{templateLabel(preview.template)}' 양식으로 읽었어요. 다른 양식으로
                  읽으려면 위에서 바꿔 주세요.
                </span>
              )}
              {upload.preview.isError && (
                <Notice tone="negative">
                  {uploadErrorMessage(previewError) ?? errorMessage(previewError)}
                </Notice>
              )}
              {upload.save.isError && (
                <Notice tone="negative">{errorMessage(upload.save.error)}</Notice>
              )}
            </Card>
          )}

          {result && (
            <Card tone="admin" as="section" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <SectionTitle>{saved ? '올린 명단 확인' : '미리 보기'}</SectionTitle>
                <span className="text-ink-2 text-[13px]">
                  {saved ? `v${saved.version}로 저장했어요` : '저장하면 이렇게 돼요'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-3 max-[640px]:grid-cols-2">
                {result.rooms !== null ? (
                  <StatTile label="읽은 호실" value={formatNumber(result.rooms)} />
                ) : (
                  <StatTile
                    label="읽은 행"
                    value={formatNumber(result.memberCount + result.rejected.length)}
                  />
                )}
                <StatTile
                  label="명단에 넣음"
                  value={formatNumber(result.memberCount)}
                  tone="positive"
                />
                <StatTile label="이전 버전 대비" value={result.summary || '변화 없음'} />
                <StatTile
                  label={result.rooms !== null ? '빠진 칸' : '빠진 행'}
                  value={formatNumber(result.rejected.length)}
                  tone={result.rejected.length ? 'negative' : 'neutral'}
                />
              </div>
              <span className="text-ink-2 text-[13px] leading-[19px]">
                {fromHouse
                  ? '하우스 사이트에서 가져온 명단이에요.'
                  : `'${templateLabel(result.template)}' 양식으로 읽었어요.`}{' '}
                추가 {formatNumber(result.changes.added)}명, 삭제{' '}
                {formatNumber(result.changes.removed)}명, 변경{' '}
                {formatNumber(result.changes.changed)}명이에요.
              </span>
              {categories && (
                <span className="text-[14px] leading-5">
                  <span className="text-ink-2 mr-1.5 text-[13px] font-semibold">
                    {result.template === 'housing' || fromHouse ? '하우스별' : '분류별'}
                  </span>
                  {categories}
                </span>
              )}
              {emailCleared && <Notice tone="warning">{emailCleared}</Notice>}
              {result.rejected.length > 0 && (
                <>
                  <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                    {result.rejected.map((r, i) => (
                      <li
                        key={`${i}-${r.row}-${r.reason}`}
                        className="flex items-start gap-2.5 text-sm leading-5"
                      >
                        <Pill tone="negative">{rejectedWhere(r)}</Pill>
                        <span className="min-w-0 pt-[3px]">{rejectedMessage(r)}</span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="self-start"
                    onClick={() => downloadRejected(result.rejected)}
                  >
                    빠진 줄만 내려받기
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
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                  <span className="text-ink-2 flex items-center gap-2 text-[13px] font-semibold">
                    학번 가리기
                    <Switch checked={masked} onChange={setMasked} label="학번 가리기" />
                  </span>
                  <TextField
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="학번이나 이름 검색"
                    aria-label="학번이나 이름 검색"
                    className="h-10 w-[200px] max-w-full rounded-[10px] text-sm"
                  />
                </div>
              </div>
              {versions.isPending ? (
                <TableSkeleton />
              ) : versions.isError ? (
                <span className="text-negative text-sm font-semibold">
                  {errorMessage(versions.error)}
                </span>
              ) : !current ? (
                <span className="text-ink-2 text-sm">아직 올린 명단이 없어요.</span>
              ) : members.isPending ? (
                <TableSkeleton />
              ) : members.isError ? (
                <span className="text-negative text-sm font-semibold">
                  {errorMessage(members.error)}
                </span>
              ) : (
                <>
                  <AdminTable
                    head={withEmail ? ['학번', '이름', '메일', '분류'] : ['학번', '이름', '분류']}
                    minWidth={withEmail ? 480 : 320}
                  >
                    {shown.map((m) => (
                      <tr key={m.studentId}>
                        <Td header>{masked ? maskStudentId(m.studentId) : m.studentId}</Td>
                        <Td>{m.name}</Td>
                        {withEmail && <Td>{m.email ?? '—'}</Td>}
                        <Td>{m.category ?? '—'}</Td>
                      </tr>
                    ))}
                  </AdminTable>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-ink-2 text-[13px]" aria-live="polite">
                      {shown.length === 0
                        ? search
                          ? '찾는 사람이 명단에 없어요.'
                          : '명단이 비어 있어요.'
                        : `${search ? '찾은 ' : ''}${formatNumber(members.data.total)}명 중 ${formatNumber((members.data.page - 1) * members.data.pageSize + 1)}번째부터 ${formatNumber((members.data.page - 1) * members.data.pageSize + shown.length)}번째까지 보여요.`}
                    </span>
                    {pages > 1 && (
                      <span className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => p - 1)}
                        >
                          이전
                        </Button>
                        <span className="text-ink-2 text-[13px] tabular-nums">
                          {page} / {pages}
                        </span>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={page >= pages}
                          onClick={() => setPage((p) => p + 1)}
                        >
                          다음
                        </Button>
                      </span>
                    )}
                  </div>
                </>
              )}
            </Card>
          )}
        </div>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-5 max-[760px]:gap-4">
          {group && (
            <Card tone="admin" as="section" className="flex flex-col gap-3.5">
              <SectionTitle>버전</SectionTitle>
              {versions.data?.length === 0 && (
                <span className="text-ink-2 text-sm">명단을 올리면 버전이 생겨요.</span>
              )}
              {versions.data?.map((v, i) => (
                <div key={v.id} className="flex flex-col gap-1">
                  <span className="flex items-center gap-2 text-[15px] font-semibold">
                    v{v.version} {i === 0 && <Pill tone="accent">현재</Pill>}
                  </span>
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    {formatNumber(v.memberCount)}명, {formatShort(v.createdAt)}에 올림
                    {v.summary ? (
                      <>
                        <br />
                        {v.summary}
                      </>
                    ) : null}
                  </span>
                </div>
              ))}
              <span className="text-ink-2 text-[13px] leading-[18px]">
                확정된 선거의 명부는 바뀌지 않아요.
              </span>
            </Card>
          )}
          {group && groups.data && (
            <RosterManage
              key={group.id}
              org={org}
              group={group}
              groups={groups.data}
              onDeleted={(r) => {
                pickGroup('');
                setRemoved({ name: group.name, result: r });
              }}
            />
          )}
          {removed && (
            <Notice tone="positive">
              '{removed.name}' 명단을 삭제했어요. 학번과 이름{' '}
              {formatNumber(removed.result.memberRows)}줄을 지웠어요.
            </Notice>
          )}
          <Card tone="admin" as="section" className="flex flex-col gap-3">
            <SectionTitle>명단 묶음</SectionTitle>
            {orgs.length > 1 && (
              <ChipSelect
                aria-label="단체"
                value={org ?? ''}
                onChange={(e) => {
                  setPickedOrg(e.target.value);
                  pickGroup('');
                }}
                className="h-11 w-full"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </ChipSelect>
            )}
            {groups.data?.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={g.id === group?.id}
                onClick={() => pickGroup(g.id)}
                className={
                  g.id === group?.id
                    ? 'bg-accent-soft text-accent-strong min-h-11 rounded-[10px] border-0 px-3 py-2 text-left text-[15px] font-bold'
                    : 'text-ink-soft bg-bg min-h-11 rounded-[10px] border-0 px-3 py-2 text-left text-[15px] font-medium'
                }
              >
                {g.name}
                {g.latestVersion !== null && (
                  <span className="text-ink-2 ml-1.5 text-[13px] font-medium">
                    v{g.latestVersion}
                  </span>
                )}
              </button>
            ))}
            {groups.data?.length === 0 && (
              <span className="text-ink-2 text-sm">아직 명단이 없어요.</span>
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
              disabled={createGroup.isPending || !!nameInvalid || !org}
              onClick={() =>
                createGroup.mutate(cleanGroupName(name), {
                  onSuccess: (g) => {
                    pickGroup(g.id);
                    setName('');
                  },
                })
              }
            >
              명단 만들기
            </Button>
            {name.trim() && nameInvalid && (
              <span className="text-negative text-[13px] font-semibold">{nameInvalid}</span>
            )}
            {createGroup.isError && (
              <Notice tone="negative">{errorMessage(createGroup.error)}</Notice>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}

export namespace RosterPage {
  export type Props = { orgIds: string[] };
}
