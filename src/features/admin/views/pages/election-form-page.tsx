import { type FormEvent, useState } from 'react';

import { useNavigate } from '@tanstack/react-router';

import {
  AdminHeader,
  Button,
  Card,
  InfoRow,
  Notice,
  Pill,
  SectionTitle,
  SegmentedControl,
  Switch,
  TextArea,
  TextField,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime, formatNumber } from '@/common/utils';
import {
  type ElectionForm,
  candidatesOf,
  defaultElectionForm,
  materialDraftsOf,
  optionsOf,
  toCreateInput,
  useCreateElection,
  useManagedOrgs,
  useVersionChoices,
  validateElectionForm,
  withMaterials,
  withOptionsText,
} from '@/features/admin/viewmodels';

import { ChipNumber, ChipSelect, MaterialsEditor, RankedSettings, SettingRow } from '../components';

const approvals = [
  '명부에 사람을 넣거나 빼는 수동 승인',
  '확정 후 명부 변경',
  '연장 일정 확정',
  '조기 종료와 취소',
  '미개표 종결과 무효 처리',
  '투표자 명단 추출',
];

export function ElectionFormPage({ orgIds }: ElectionFormPage.Props) {
  const navigate = useNavigate();
  const orgs = useManagedOrgs(orgIds);
  const [form, setForm] = useState<ElectionForm>(() => defaultElectionForm());
  const [pickedOrg, setPickedOrg] = useState('');
  const org = orgs.find((o) => o.id === pickedOrg)?.id ?? orgs[0]?.id;
  const [errors, setErrors] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const versions = useVersionChoices(org);
  const create = useCreateElection();

  const set = <K extends keyof ElectionForm>(key: K, value: ElectionForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const picked = versions.choices.find((v) => v.id === form.groupVersionId);
  const candidates = candidatesOf(form);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // 분류로 거르면 선거인 수가 명단 인원보다 적을 수 있다. 그때는 서버가 확정할 때 다시 확인한다.
    const found = validateElectionForm(
      form,
      form.categoryFilter.trim() ? undefined : picked?.memberCount,
    );
    if (!org) found.unshift('선거를 만들 수 있는 단체가 없어요.');
    setErrors(found);
    setSubmitted(true);
    if (found.length || !org) return;
    create.mutate(
      { org, input: toCreateInput(form) },
      {
        onSuccess: (created) =>
          navigate({ to: '/admin/elections/$id', params: { id: created.id } }),
      },
    );
  };

  return (
    <form onSubmit={submit} className="contents">
      <AdminHeader eyebrow="새 선거" title="투표 규칙을 정해 주세요" />
      <div className="flex flex-wrap items-start gap-6 max-[760px]:gap-4">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5 max-[760px]:gap-4">
          <Card tone="admin" as="section" className="flex flex-col gap-4">
            <SectionTitle>기본 정보</SectionTitle>
            <Field label="선거 이름">
              <TextField
                value={form.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="제16대 G하우스장 선거"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3 max-[520px]:grid-cols-1">
              <Field label="시작">
                <TextField
                  type="datetime-local"
                  value={form.opensAt}
                  onChange={(e) => set('opensAt', e.target.value)}
                />
              </Field>
              <Field label="종료">
                <TextField
                  type="datetime-local"
                  value={form.closesAt}
                  onChange={(e) => set('closesAt', e.target.value)}
                />
              </Field>
            </div>
            {orgs.length > 1 && (
              <Field label="단체">
                <ChipSelect
                  value={org ?? ''}
                  onChange={(e) => {
                    setPickedOrg(e.target.value);
                    set('groupVersionId', '');
                  }}
                  className="h-12 w-full"
                >
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </ChipSelect>
              </Field>
            )}
            {orgs.length === 0 && (
              <Notice tone="warning">선거를 만들 수 있는 단체가 없어요.</Notice>
            )}
            <Field label="명단 버전">
              <ChipSelect
                value={form.groupVersionId}
                onChange={(e) => set('groupVersionId', e.target.value)}
                className="h-12 w-full"
                disabled={versions.choices.length === 0}
              >
                <option value="">
                  {versions.choices.length > 0
                    ? '골라 주세요'
                    : org && versions.isPending
                      ? '불러오는 중이에요'
                      : '명단 화면에서 먼저 명단을 올려 주세요'}
                </option>
                {versions.choices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.groupName} v{v.version} ({formatNumber(v.memberCount)}명)
                  </option>
                ))}
              </ChipSelect>
            </Field>
            {versions.error && <Notice tone="negative">{errorMessage(versions.error)}</Notice>}
            <Field label="분류 (선택)">
              <TextField
                value={form.categoryFilter}
                onChange={(e) => set('categoryFilter', e.target.value)}
                placeholder="예: G — 명단의 분류 열이 이 값인 사람만"
              />
            </Field>
          </Card>

          <Card tone="admin" as="section" className="flex flex-col gap-5">
            <SectionTitle>투표 방식</SectionTitle>
            <Choice label="투표 내용">
              <SegmentedControl
                label="투표 내용"
                value="SECRET"
                onChange={() => undefined}
                options={[
                  { value: 'SECRET', label: '비밀투표' },
                  { value: 'OPEN', label: '기명투표 (준비 중)', disabled: true },
                ]}
              />
            </Choice>
            <Choice label="안건 유형">
              <SegmentedControl
                label="안건 유형"
                value={form.contestType}
                onChange={(v) => set('contestType', v)}
                options={[
                  { value: 'SINGLE', label: '1명 선택' },
                  { value: 'YES_NO', label: '찬반' },
                  { value: 'RANKED', label: '순위 선택' },
                ]}
              />
            </Choice>
            <Field label="문항 (선택)">
              <TextField
                value={form.contestTitle}
                onChange={(e) => set('contestTitle', e.target.value)}
                placeholder="하우스장으로 누구를 선택하시겠어요?"
              />
            </Field>
            {form.contestType !== 'YES_NO' && (
              <Field label="후보 (한 줄에 하나, 기호순)">
                <TextArea
                  rows={4}
                  value={form.optionsText}
                  onChange={(e) => setForm((f) => withOptionsText(f, e.target.value))}
                  placeholder={
                    form.contestType === 'RANKED' ? '김하늘\n박바다\n이산들' : '김하늘\n박바다'
                  }
                />
              </Field>
            )}
            <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
              투표용지: {optionsOf(form).join(', ') || '—'}
              {form.contestType === 'RANKED' && form.abstain && optionsOf(form).length > 0
                ? ', 기권'
                : ''}
            </p>
            {form.contestType === 'RANKED' && (
              <RankedSettings
                denominator={form.rankedDenominator}
                tieBreak={form.rankedTieBreak}
                onDenominator={(v) => set('rankedDenominator', v)}
                onTieBreak={(v) => set('rankedTieBreak', v)}
              />
            )}
          </Card>

          <Card tone="admin" as="section" className="flex flex-col gap-2">
            <SectionTitle>후보별 참고 자료</SectionTitle>
            <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
              정책자료집, 포스터 같은 자료를 링크로 붙여요. 파일은 올릴 수 없고, 주소는 https:// 로
              시작해야 해요. 유권자는 선거 안내와 투표 화면에서 열어 볼 수 있어요.
            </p>
            {candidates.length === 0 ? (
              <p className="text-ink-2 m-0 pt-1 text-[15px]">후보를 먼저 적어 주세요.</p>
            ) : (
              <div className="flex flex-col pt-2">
                {candidates.map((candidate, i) => (
                  <MaterialsEditor
                    key={i}
                    candidate={candidate}
                    number={form.contestType !== 'YES_NO' ? i + 1 : undefined}
                    value={materialDraftsOf(form, i)}
                    onChange={(next) => setForm((f) => withMaterials(f, i, next))}
                    showAllIssues={submitted}
                  />
                ))}
              </div>
            )}
          </Card>

          <Card tone="admin" as="section" className="px-6 py-2">
            <SectionTitle className="pt-4 pb-1">개표 기준과 연장</SectionTitle>
            <SettingRow title="개표 기준" description="투표율이 기준에 못 미치면 표를 열지 않아요.">
              <ChipNumber
                label="개표 기준 투표율"
                value={form.quorumPct}
                onChange={(v) => set('quorumPct', v)}
                suffix="% 이상"
                min={1}
                max={100}
                disabled={!form.quorumEnabled}
              />
              <Switch
                label="개표 기준"
                checked={form.quorumEnabled}
                onChange={(v) => set('quorumEnabled', v)}
              />
            </SettingRow>
            <SettingRow title="연장 허용" description="최대 1회, 본 투표 시간 이내">
              <Pill>준비 중</Pill>
              <Switch label="연장 허용" checked={false} onChange={() => undefined} disabled />
            </SettingRow>
            <SettingRow
              title="조기 종료 허용"
              description="투표 중에 관리자가 직접 끝낼 수 있어요."
            >
              <Switch
                label="조기 종료 허용"
                checked={form.allowEarlyClose}
                onChange={(v) => set('allowEarlyClose', v)}
              />
            </SettingRow>
            <SettingRow
              title="오차 한도"
              description="발급 수와 제출 수의 차이가 한도를 넘으면 개표를 보류해요."
            >
              <ChipNumber
                label="오차 한도"
                value={form.errorLimitPct}
                onChange={(v) => set('errorLimitPct', v)}
                suffix="%"
                max={100}
                disabled={!form.errorLimitEnabled}
              />
              <Switch
                label="오차 한도"
                checked={form.errorLimitEnabled}
                onChange={(v) => set('errorLimitEnabled', v)}
              />
            </SettingRow>
          </Card>

          <Card tone="admin" as="section" className="px-6 py-2">
            <SectionTitle className="pt-4 pb-1">투표 조건</SectionTitle>
            <SettingRow
              title="재투표(표 수정)"
              description="마감 전 다시 제출하면 마지막 표만 유효해요."
            >
              <Switch
                label="재투표(표 수정)"
                checked={form.revote}
                onChange={(v) => set('revote', v)}
              />
            </SettingRow>
            <SettingRow
              title="기권 선택지"
              description={
                form.contestType === 'RANKED'
                  ? '어느 후보에게도 순위를 주지 않는 표예요. 투표율에 포함되고 득표에는 포함되지 않아요.'
                  : '기권은 투표율에 포함되고 득표에는 포함되지 않아요.'
              }
            >
              <Switch
                label="기권 선택지"
                checked={form.abstain}
                onChange={(v) => set('abstain', v)}
              />
            </SettingRow>
            <SettingRow title="선택지 순서 무작위" description="끄면 기호순으로 보여요.">
              <Switch
                label="선택지 순서 무작위"
                checked={form.shuffle}
                onChange={(v) => set('shuffle', v)}
              />
            </SettingRow>
            <SettingRow title="이의제기 기간" description="결과 공표 후 확정까지">
              <ChipNumber
                label="이의제기 기간"
                value={form.objectionHours}
                onChange={(v) => set('objectionHours', v)}
                suffix="시간"
                disabled={!form.objectionEnabled}
              />
              <Switch
                label="이의제기 기간"
                checked={form.objectionEnabled}
                onChange={(v) => set('objectionEnabled', v)}
              />
            </SettingRow>
          </Card>

          <Card tone="admin" as="section" className="px-6 py-2">
            <SectionTitle className="pt-4 pb-1">공개와 검증</SectionTitle>
            <SettingRow title="정족수 진행 표시">
              <Switch
                label="정족수 진행 표시"
                checked={form.showQuorumProgress}
                onChange={(v) => set('showQuorumProgress', v)}
              />
            </SettingRow>
            <SettingRow
              title="투표율 페이지"
              description="누가 볼 수 있는지 골라요. 득표와 명단은 나오지 않아요."
            >
              <ChipSelect
                aria-label="투표율 갱신 주기"
                value={form.turnoutRefreshMin}
                disabled={form.turnoutVisibility === 'NONE'}
                onChange={(e) => set('turnoutRefreshMin', Number(e.target.value))}
              >
                <option value={0}>실시간</option>
                <option value={10}>10분마다 갱신</option>
                <option value={60}>1시간마다 갱신</option>
                <option value={-1}>마감 후에만</option>
              </ChipSelect>
              <SegmentedControl
                label="투표율 페이지 공개 범위"
                value={form.turnoutVisibility}
                onChange={(v) => set('turnoutVisibility', v)}
                options={[
                  { value: 'NONE', label: '만들지 않음' },
                  { value: 'ELECTORATE', label: '투표권자만' },
                  { value: 'PUBLIC', label: '전체 공개' },
                ]}
              />
            </SettingRow>
            <SettingRow
              title="증명 공개"
              description="표의 증명과 위원의 복호화 증명을 게시판에 실어, 누구나 결과를 다시 계산할 수 있어요."
            >
              <Pill tone="accent">항상 켜짐</Pill>
            </SettingRow>
          </Card>

          <Card tone="admin" as="section" className="px-6 pt-2 pb-3">
            <div className="flex items-center justify-between gap-3 pt-4 pb-1">
              <SectionTitle>다자 승인</SectionTitle>
              <Pill>준비 중</Pill>
            </div>
            <p className="text-ink-2 m-0 mb-1 text-[13px] leading-[18px]">발의자를 뺀 승인자 수</p>
            {approvals.map((name) => (
              <div
                key={name}
                className="border-line text-ink-2 flex items-center justify-between gap-3 border-b py-3 text-[15px] last:border-b-0"
              >
                <span>{name}</span>
                <span className="font-bold">—</span>
              </div>
            ))}
          </Card>
        </div>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-5 max-[760px]:gap-4">
          <Card tone="admin" as="section" className="flex flex-col gap-4">
            <SectionTitle>요약</SectionTitle>
            <InfoRow label="선거">{form.title || '—'}</InfoRow>
            <InfoRow label="시작">{form.opensAt ? formatDateTime(form.opensAt) : '—'}</InfoRow>
            <InfoRow label="종료">{form.closesAt ? formatDateTime(form.closesAt) : '—'}</InfoRow>
            <InfoRow label="명단">
              {picked ? `${picked.groupName} v${picked.version}` : '—'}
            </InfoRow>
            <InfoRow label="선거인">
              {picked ? `${formatNumber(picked.memberCount)}명` : '—'}
            </InfoRow>
          </Card>
          <Card
            tone="admin"
            as="section"
            className="bg-accent-soft flex flex-col gap-2 shadow-none"
          >
            <span className="text-accent-strong text-[15px] font-bold">
              따로 켜지 않아도 지켜지는 것
            </span>
            <ul className="text-accent-strong m-0 flex list-disc flex-col gap-1 pl-4 text-[13px] leading-5">
              <li>관리 화면에서 한 일은 모두 감사 기록에 남아요.</li>
              <li>선거를 확정하면 설정을 바꿀 수 없어요.</li>
              <li>마감 전에는 누구도 중간 집계를 볼 수 없어요.</li>
              <li>표는 암호화되고, 본인 확인과 분리된 투표함에 따로 보관돼요.</li>
              <li>투표 자격은 명부로만 정해져요.</li>
            </ul>
          </Card>
          <Card tone="admin" as="section" className="flex flex-col gap-3">
            {errors.length > 0 && (
              <Notice tone="negative" icon={false}>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Notice>
            )}
            {create.isError && <Notice tone="negative">{errorMessage(create.error)}</Notice>}
            <span className="text-ink-2 text-[13px] leading-[18px]">
              초안으로 저장돼요. 다음 화면에서 개표 위원을 지정하고 확정해요.
            </span>
            <Button type="submit" size="sm" block disabled={create.isPending}>
              {create.isPending ? '저장하는 중' : '초안 만들기'}
            </Button>
          </Card>
        </aside>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-2">
      <span className="text-ink-2 text-sm font-semibold">{label}</span>
      {children}
    </label>
  );
}

function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-[15px] font-semibold">{label}</span>
      {children}
    </div>
  );
}

export namespace ElectionFormPage {
  export type Props = { orgIds: string[] };
}
