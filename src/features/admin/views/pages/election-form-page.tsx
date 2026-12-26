import { type FormEvent, useState } from 'react';

import { Link, useNavigate } from '@tanstack/react-router';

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
  buttonClass,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatDateTime, formatNumber } from '@/common/utils';
import {
  type AdminStatus,
  EXTENSION_HOURS_MAX,
  type ElectionForm,
  MAX_OTHER_APPROVERS,
  WIN_RULE_CHOICES,
  approvalGroupsFor,
  candidatesOf,
  electorateTotalOf,
  defaultElectionForm,
  electionHomeError,
  electionHomeOf,
  MAX_TRUSTEES,
  MIN_KEY_THRESHOLD,
  formFromStatus,
  keyThresholdAdvice,
  materialDraftsOf,
  optionsOf,
  toCreateInput,
  usesThreshold,
  useCreateElection,
  useManagedOrgs,
  useUpdateElection,
  useVersionChoices,
  validateElectionForm,
  withMaterials,
  withOptionsText,
} from '@/features/admin/viewmodels';
import { LOGIN_GATE_NOTE } from '@/features/election';

import {
  ChipNumber,
  ChipSelect,
  ElectorateFields,
  MaterialsEditor,
  MilestonesEditor,
  RankedSettings,
  SettingRow,
  VisibilityField,
} from '../components';

/**
 * 선거 설정. 새 선거를 만들 때와 초안을 고칠 때 같은 화면을 쓴다.
 * 고칠 때는 edit 으로 초안의 지금 설정을 받아 채워 두고, 저장하면 초안을 덮어쓴다.
 */
export function ElectionFormPage({ orgIds, edit }: ElectionFormPage.Props) {
  const navigate = useNavigate();
  const orgs = useManagedOrgs(orgIds);
  const [form, setForm] = useState<ElectionForm>(() =>
    edit
      ? formFromStatus(edit.status)
      : {
          ...defaultElectionForm(),
          // 단체가 없으면 명부를 쓸 수 없으므로, 만들 수 있는 방식을 먼저 골라 둔다
          electorateMode: orgIds.length > 0 ? 'ROSTER' : 'OPEN',
        },
  );
  const [pickedOrg, setPickedOrg] = useState('');
  const home = electionHomeOf(orgs, pickedOrg, form.electorateMode);
  // 고칠 때는 만들 때 정한 곳을 그대로 쓴다. 단체 없이 만든 투표에는 명단이 없다.
  const personal = edit ? !!edit.status.org?.personal : home.personal;
  const org = edit ? (personal ? undefined : edit.status.orgId) : home.org;
  const [errors, setErrors] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const versions = useVersionChoices(org);
  const create = useCreateElection();
  const update = useUpdateElection(edit?.id ?? '');
  const saving = create.isPending || update.isPending;
  const failure = create.isError ? create.error : update.isError ? update.error : null;
  const ruleType = form.contestType === 'YES_NO' ? 'YES_NO' : 'SINGLE';

  const set = <K extends keyof ElectionForm>(key: K, value: ElectionForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const picked = versions.choices.find((v) => v.id === form.groupVersionId);
  // 분류로 거르면 그 분류의 사람만 선거인이 된다. 인원을 모르면(옛 응답) undefined
  const category = form.categoryFilter.trim();
  const electors = !picked
    ? undefined
    : !category
      ? picked.memberCount
      : picked.categories
        ? (picked.categories.find((c) => c.category === category)?.count ?? 0)
        : undefined;
  const candidates = candidatesOf(form);
  const openElectorate = form.electorateMode === 'OPEN';
  const total = electorateTotalOf(form);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // 분류로 거르면 선거인 수가 명단 인원보다 적을 수 있다. 그때는 서버가 확정할 때 다시 확인한다.
    const found = validateElectionForm(form, electors);
    const homeless = edit ? null : electionHomeError(home);
    if (homeless) found.unshift(homeless);
    setErrors(found);
    setSubmitted(true);
    if (found.length) return;
    if (edit) {
      update.mutate(toCreateInput(form, edit.status.keyMode?.mode ?? 'ALL'), {
        onSuccess: () => navigate({ to: '/admin/elections/$id', params: { id: edit.id } }),
      });
      return;
    }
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
      <AdminHeader
        eyebrow={edit ? '초안 고치기' : '새 선거'}
        title={edit ? '투표 규칙을 고쳐 주세요' : '투표 규칙을 정해 주세요'}
      />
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
            <ElectorateFields
              form={form}
              set={set}
              versions={versions.choices}
              versionsPending={!!org && versions.isPending}
              versionsError={versions.error}
              editing={!!edit}
              personal={personal}
              locked={!!edit && personal}
            >
              {!edit && home.options.length > 0 && (
                <Field label="단체">
                  <ChipSelect
                    value={home.value}
                    onChange={(e) => {
                      setPickedOrg(e.target.value);
                      set('groupVersionId', '');
                    }}
                    className="h-12 w-full"
                  >
                    {home.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </ChipSelect>
                </Field>
              )}
              {personal && (
                <Notice>
                  투표 화면에는 단체 이름 대신 만든 사람의 이름이 보여요. 다른 사람의 첫 화면에는
                  나오지 않으니, 만든 뒤에 주소를 직접 알려 주세요.
                </Notice>
              )}
              {!edit && electionHomeError(home) && (
                <Notice tone="warning">
                  <span className="flex flex-col items-start gap-3">
                    선거인 명부로 투표를 받으려면 단체가 필요해요. 단체 없이 만들려면 로그인한 모든
                    사용자를 골라 주세요.
                    <Link
                      to="/orgs/new"
                      className={buttonClass({ variant: 'secondary', size: 'sm' })}
                    >
                      단체 만들기
                    </Link>
                  </span>
                </Notice>
              )}
            </ElectorateFields>
          </Card>

          <Card tone="admin" as="section" className="flex flex-col gap-5">
            <SectionTitle>투표 방식</SectionTitle>
            <Choice label="투표 내용">
              <SegmentedControl
                label="투표 내용"
                value={form.ballotType}
                onChange={(v) => set('ballotType', v)}
                options={[
                  { value: 'SECRET', label: '비밀투표' },
                  { value: 'OPEN', label: '기명투표' },
                ]}
              />
            </Choice>
            {form.ballotType === 'OPEN' && (
              <Notice tone="warning">
                기명투표는 누가 무엇을 골랐는지 기록돼요. 개표한 뒤에 선거 관리자가 사람별 선택을 볼
                수 있고, 선거인에게는 투표하기 전에 이 사실을 알려요. 표를 암호화하지 않아서 개표
                위원과 투표함을 쓰지 않아요.
              </Notice>
            )}
            {form.ballotType === 'SECRET' && (
              <>
                <Choice label="개표에 필요한 위원">
                  <SegmentedControl
                    label="개표에 필요한 위원"
                    value={form.keyMode}
                    onChange={(v) => set('keyMode', v)}
                    options={[
                      { value: 'ALL', label: '전원 참여' },
                      { value: 'THRESHOLD', label: '일부만 (실험 기능)' },
                    ]}
                  />
                </Choice>
                {usesThreshold(form) && (
                  <>
                    <Choice label="필요한 위원 수">
                      <ChipNumber
                        label="개표에 필요한 위원 수"
                        value={form.keyThreshold}
                        min={MIN_KEY_THRESHOLD}
                        max={MAX_TRUSTEES}
                        suffix="명"
                        onChange={(v) => set('keyThreshold', v)}
                      />
                    </Choice>
                    <Notice tone="warning">
                      실험 기능이에요. 개표 위원 가운데 여기서 정한 수만 모이면 개표할 수 있어서,
                      위원 한두 명이 키를 잃어도 결과를 낼 수 있어요. 대신 같은 수의 위원이 짜면
                      개표 전에 표를 열 수 있어요. 전원 참여에서는 위원 모두가 짜야 하는 일이에요.
                      이 절차는 아직 외부 검토를 받지 않았어요. 확정한 뒤에는 방식과 수를 바꿀 수
                      없어요.
                    </Notice>
                    {keyThresholdAdvice(form.keyThreshold, edit?.status.trustees.length) && (
                      <Notice tone="warning">
                        {keyThresholdAdvice(form.keyThreshold, edit?.status.trustees.length)}
                      </Notice>
                    )}
                    {edit?.status.keyMode?.mode === 'THRESHOLD' &&
                      edit.status.keyMode.threshold !== form.keyThreshold && (
                        <Notice tone="warning">
                          필요한 위원 수를 바꾸면 진행하던 키 절차는 버리고 처음부터 다시 해요.
                        </Notice>
                      )}
                  </>
                )}
              </>
            )}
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
            {form.contestType !== 'RANKED' && (
              <>
                {form.contestType === 'YES_NO' && (
                  <Choice label="찬반으로 묻는 것">
                    <SegmentedControl
                      label="찬반으로 묻는 것"
                      value={form.yesNoSubject}
                      onChange={(v) => set('yesNoSubject', v)}
                      options={[
                        { value: 'MOTION', label: '안건 (가결, 부결)' },
                        { value: 'CANDIDATE', label: '후보 (당선, 낙선)' },
                      ]}
                    />
                  </Choice>
                )}
                <Choice label={form.contestType === 'YES_NO' ? '가결 기준' : '당선 기준'}>
                  <ChipSelect
                    aria-label={form.contestType === 'YES_NO' ? '가결 기준' : '당선 기준'}
                    value={form.winRule[ruleType]}
                    onChange={(e) =>
                      set('winRule', {
                        ...form.winRule,
                        [ruleType]: e.target.value as ElectionForm['winRule']['SINGLE'],
                      })
                    }
                  >
                    {WIN_RULE_CHOICES[ruleType].map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </ChipSelect>
                </Choice>
                <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
                  결과 화면에 이 기준으로 당선이나 가결 여부를 함께 보여 줘요. 기권은 유효 투표에서
                  빼고, 정확히 절반은 과반으로 보지 않아요.
                </p>
              </>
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
            <SettingRow
              title="개표 기준"
              description="기준을 두면 투표율이 거기에 못 미칠 때 표를 열지 않아요. 그래도 열어야 할 때는 선거 관리자가 이유를 적고 강제로 개표할 수 있고, 그 사실은 결과에 나와요. 두지 않으면 투표율과 상관없이 개표해요."
            >
              {form.quorumEnabled && (
                <ChipNumber
                  label="개표 기준 투표율"
                  value={form.quorumPct}
                  onChange={(v) => set('quorumPct', v)}
                  suffix="% 이상"
                  min={1}
                  max={100}
                />
              )}
              <SegmentedControl
                label="개표 기준"
                value={form.quorumEnabled ? 'on' : 'off'}
                onChange={(v) =>
                  setForm((f) => ({
                    ...f,
                    quorumEnabled: v === 'on',
                    // 연장은 개표 기준이 있을 때만 쓴다
                    extensionEnabled: v === 'on' && f.extensionEnabled,
                  }))
                }
                options={[
                  { value: 'off', label: '개표 기준 없음' },
                  { value: 'on', label: '기준 두기' },
                ]}
              />
            </SettingRow>
            <SettingRow
              title="투표율 마일스톤"
              description="투표율이 어디까지 왔는지 보여 주는 표시예요. 투표율 막대에 눈금으로 나오고, 개표 기준과 달리 개표를 막지 않아요. 개표 기준이 없어도 둘 수 있고 다섯 개까지 적을 수 있어요."
            />
            <MilestonesEditor
              value={form.milestones}
              onChange={(v) => set('milestones', v)}
              showAllIssues={submitted}
            />
            <SettingRow
              title="연장 허용"
              description="투표율이 개표 기준에 못 미쳤을 때 종료 시각을 늦출 수 있어요."
            >
              <ChipNumber
                label="연장 횟수"
                value={form.extensionMax}
                onChange={(v) => set('extensionMax', v)}
                suffix="번까지"
                min={1}
                max={10}
                disabled={!form.extensionEnabled}
              />
              <Switch
                label="연장 허용"
                checked={form.extensionEnabled}
                onChange={(v) => set('extensionEnabled', v)}
              />
            </SettingRow>
            <SettingRow
              title="한 번에 늘릴 수 있는 시간"
              description="끄면 처음 정한 투표 기간만큼까지 늘릴 수 있어요. 켜면 여기에 적은 시간까지만 늘릴 수 있어요."
            >
              <ChipNumber
                label="한 번에 늘릴 수 있는 시간"
                value={form.extensionHours}
                onChange={(v) => set('extensionHours', v)}
                suffix="시간까지"
                min={1}
                max={EXTENSION_HOURS_MAX}
                disabled={!form.extensionEnabled || !form.extensionLimitEnabled}
              />
              <Switch
                label="한 번에 늘릴 수 있는 시간 정하기"
                checked={form.extensionEnabled && form.extensionLimitEnabled}
                disabled={!form.extensionEnabled}
                onChange={(v) => set('extensionLimitEnabled', v)}
              />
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
            <div className="border-line flex flex-col gap-3 border-b py-5">
              <div className="flex flex-col gap-[5px]">
                <span className="text-[15px] font-semibold">공개 범위</span>
                <span className="text-ink-2 text-[13px] leading-[18px]">
                  이 선거의 공고, 투표율, 결과를 누가 볼 수 있는지 골라요. 투표는 무엇을 고르든
                  선거인만 할 수 있어요. 확정한 뒤에도 바꿀 수 있어요.
                </span>
              </div>
              <VisibilityField
                value={form.visibility}
                onChange={(v) => set('visibility', v)}
                openElectorate={openElectorate}
              />
            </div>
            <SettingRow
              title="투표율 페이지"
              description={
                form.visibility === 'PUBLIC'
                  ? '누가 볼 수 있는지 골라요. 득표와 명단은 나오지 않아요.'
                  : '누가 볼 수 있는지 골라요. 득표와 명단은 나오지 않아요. 공개 범위를 좁힌 선거라서, 전체 공개를 골라도 그 범위 안의 사람만 볼 수 있어요.'
              }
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
                  { value: 'ELECTORATE', label: openElectorate ? '로그인한 사람만' : '투표권자만' },
                  { value: 'PUBLIC', label: '전체 공개' },
                ]}
              />
            </SettingRow>
            <SettingRow
              title="증명 공개"
              description={
                form.visibility === 'PUBLIC'
                  ? '표의 증명과 위원의 복호화 증명을 게시판에 실어, 누구나 결과를 다시 계산할 수 있어요.'
                  : '표의 증명과 위원의 복호화 증명을 게시판에 실어, 공개 기록을 가진 사람은 결과를 다시 계산할 수 있어요.'
              }
            >
              <Pill tone="accent">항상 켜짐</Pill>
            </SettingRow>
            {openElectorate ? (
              <SettingRow
                title="참여자 확인"
                description="명부가 없어서, 선거 관리자가 참여한 사람의 학번과 이름을 보고 자격이 없는 참여를 무효로 처리해요. 볼 때마다 감사 기록에 남고, 무엇을 골랐는지는 볼 수 없어요."
              >
                <Pill tone="accent">항상 켜짐</Pill>
              </SettingRow>
            ) : (
              <SettingRow
                title="참여 현황 보기"
                description="선거 관리자가 누가 아직 투표하지 않았는지 볼 수 있어요. 볼 때마다 감사 기록에 남고, 무엇을 골랐는지는 볼 수 없어요."
              >
                <Switch
                  label="참여 현황 보기"
                  checked={form.voterListEnabled}
                  onChange={(v) => set('voterListEnabled', v)}
                />
              </SettingRow>
            )}
            <SettingRow
              title={openElectorate ? '투표 중에도 참여자 보기' : '투표 중에도 참여 현황 보기'}
              description="끄면 투표가 끝난 뒤에만 볼 수 있어요. 투표 중에 누가 아직 투표하지 않았는지 알 수 없게 하려면 꺼 주세요."
            >
              <Switch
                label="투표 중에도 보기"
                checked={(openElectorate || form.voterListEnabled) && form.voterListWhileOpen}
                disabled={!openElectorate && !form.voterListEnabled}
                onChange={(v) => set('voterListWhileOpen', v)}
              />
            </SettingRow>
          </Card>

          <Card tone="admin" as="section" className="px-6 py-2">
            <SectionTitle className="pt-4 pb-1">다자 승인</SectionTitle>
            <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
              민감한 일을 한 사람이 혼자 처리하지 못하게 해요. 요청한 사람 말고 몇 명이 더 승인해야
              실행할지 정해 주세요. 0명이면 혼자 처리해요. 확정한 뒤에는 바꿀 수 없어요.
            </p>
            {approvalGroupsFor(form.electorateMode, form.quorumEnabled).map((g) => (
              <SettingRow key={g.key} title={g.label} description={g.description}>
                <ChipNumber
                  label={`${g.label}에 필요한 다른 승인자 수`}
                  value={form.approvals[g.key]}
                  onChange={(v) => set('approvals', { ...form.approvals, [g.key]: v })}
                  suffix="명"
                  min={0}
                  max={MAX_OTHER_APPROVERS}
                />
              </SettingRow>
            ))}
          </Card>
        </div>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-5 max-[760px]:gap-4">
          <Card tone="admin" as="section" className="flex flex-col gap-4">
            <SectionTitle>요약</SectionTitle>
            <InfoRow label="선거">{form.title || '—'}</InfoRow>
            <InfoRow label="시작">{form.opensAt ? formatDateTime(form.opensAt) : '—'}</InfoRow>
            <InfoRow label="종료">{form.closesAt ? formatDateTime(form.closesAt) : '—'}</InfoRow>
            {openElectorate ? (
              <>
                <InfoRow label="투표할 수 있는 사람">로그인한 모든 사용자</InfoRow>
                <InfoRow label="전체 학생 수">
                  {total !== null ? `${formatNumber(total)}명` : '—'}
                </InfoRow>
              </>
            ) : (
              <>
                <InfoRow label="명단">
                  {picked ? `${picked.groupName} v${picked.version}` : '—'}
                </InfoRow>
                <InfoRow label="선거인">
                  {electors !== undefined
                    ? `${formatNumber(electors)}명${category ? ` (${category} 분류)` : ''}`
                    : picked
                      ? '확정할 때 정해져요'
                      : '—'}
                </InfoRow>
              </>
            )}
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
              <li>
                {form.ballotType === 'OPEN'
                  ? '마감 전에는 관리 화면에 중간 집계를 보여 주지 않아요.'
                  : '표는 암호화돼 있어서, 개표 위원이 모여 복호화하기 전에는 관리자도 득표를 볼 수 없어요.'}
              </li>
              <li>
                {form.ballotType === 'OPEN'
                  ? '기명투표의 사람별 선택은 개표한 뒤에 권한이 있는 관리자만 볼 수 있어요.'
                  : '표는 암호화되고, 본인 확인과 분리된 투표함에 따로 보관돼요.'}
              </li>
              <li>
                {openElectorate
                  ? `한 사람은 한 번만 투표할 수 있어요. ${LOGIN_GATE_NOTE}`
                  : '투표 자격은 명부로만 정해져요.'}
              </li>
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
            {failure != null && <Notice tone="negative">{errorMessage(failure)}</Notice>}
            <span className="text-ink-2 text-[13px] leading-[18px]">
              {edit
                ? '초안을 덮어써요. 확정하기 전까지는 몇 번이든 고칠 수 있어요.'
                : form.ballotType === 'OPEN'
                  ? '초안으로 저장돼요. 다음 화면에서 확인하고 확정해요.'
                  : usesThreshold(form)
                    ? '초안으로 저장돼요. 다음 화면에서 개표 위원을 지정하면 위원들이 키 절차를 함께 치르고, 그 뒤에 확정해요.'
                    : '초안으로 저장돼요. 다음 화면에서 개표 위원을 지정하고 확정해요.'}
            </span>
            <Button type="submit" size="sm" block disabled={saving}>
              {saving ? '저장하는 중' : edit ? '초안 저장' : '초안 만들기'}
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
  export type Props = {
    orgIds: string[];
    /** 초안을 고칠 때: 선거 id 와 지금 설정 */
    edit?: { id: string; status: AdminStatus };
  };
}
