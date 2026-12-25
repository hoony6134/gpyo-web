import { type ReactNode } from 'react';

import { Notice, SegmentedControl, TextField } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatNumber } from '@/common/utils';
import {
  ELECTORATE_NOTE_MAX,
  type ElectionForm,
  type VersionChoice,
} from '@/features/admin/viewmodels';
import { LOGIN_GATE_NOTE } from '@/features/election';

import { ChipSelect } from './setting-row';

/**
 * 선거 설정의 "누가 투표하나요": 선거인 명부로 정할지, 로그인한 모든 사용자에게 열지.
 * 명부 방식이면 명단 버전과 분류를, 명부 없는 방식이면 투표율의 분모로 쓸 전체 학생 수와 출처를 받는다.
 */
export function ElectorateFields({
  form,
  set,
  versions,
  versionsPending,
  versionsError,
  editing,
  personal,
  locked,
  children,
}: ElectorateFields.Props) {
  const open = form.electorateMode === 'OPEN';
  const categories = versions.find((v) => v.id === form.groupVersionId)?.categories ?? [];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-[15px] font-semibold">투표할 수 있는 사람</span>
        {locked ? (
          <span className="text-[15px]">로그인한 모든 사용자</span>
        ) : (
          <SegmentedControl
            label="투표할 수 있는 사람"
            value={form.electorateMode}
            onChange={(v) => set('electorateMode', v)}
            options={[
              { value: 'ROSTER', label: '선거인 명부' },
              { value: 'OPEN', label: '로그인한 모든 사용자' },
            ]}
          />
        )}
      </div>
      {locked && (
        <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
          단체 없이 만든 투표라서 선거인 명부로 바꿀 수 없어요. 명부가 필요하면 단체에서 새로 만들어
          주세요.
        </p>
      )}
      {children}
      {open ? (
        <>
          <Notice>
            명부 없이, 로그인한 사람이면 누구나 한 번 투표할 수 있어요. {LOGIN_GATE_NOTE} 참여한
            사람의 학번과 이름은 투표권을 받을 때 기록되고, 마감한 뒤에 자격이 없는 참여자를 찾아
            무효로 처리할 수 있어요.
          </Notice>
          <Field label="전체 학생 수">
            <TextField
              inputMode="numeric"
              value={form.electorateTotal}
              onChange={(e) => set('electorateTotal', e.target.value)}
              placeholder="예: 1320"
            />
          </Field>
          <Field label="전체 학생 수의 출처">
            <TextField
              value={form.electorateNote}
              maxLength={ELECTORATE_NOTE_MAX}
              onChange={(e) => set('electorateNote', e.target.value)}
              placeholder="예: 2026년 1학기 재학생 수, 학사지원팀 확인"
            />
          </Field>
          <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
            투표율과 개표 기준, 마일스톤은 이 수를 분모로 계산해요. 확정하면 바꿀 수 없고, 출처와
            함께 누구나 볼 수 있어요.
            {!personal &&
              ' 확인된 단체의 선거는 모든 사용자의 첫 화면에 나오고, 그렇지 않은 단체의 선거는 주소를 받은 사람만 들어올 수 있어요.'}
          </p>
        </>
      ) : (
        <>
          <Field label="명단 버전">
            <ChipSelect
              value={form.groupVersionId}
              onChange={(e) => set('groupVersionId', e.target.value)}
              className="h-12 w-full"
              disabled={versions.length === 0}
            >
              <option value="">
                {versions.length > 0
                  ? '골라 주세요'
                  : versionsPending
                    ? '불러오는 중이에요'
                    : '명단 화면에서 먼저 명단을 올려 주세요'}
              </option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.groupName} v{v.version} ({formatNumber(v.memberCount)}명)
                </option>
              ))}
            </ChipSelect>
          </Field>
          {versionsError != null && <Notice tone="negative">{errorMessage(versionsError)}</Notice>}
          <Field label="분류 (선택)">
            {categories.length > 0 ? (
              <ChipSelect
                value={form.categoryFilter}
                onChange={(e) => set('categoryFilter', e.target.value)}
                className="h-12 w-full"
                aria-label="분류"
              >
                <option value="">명단 전체</option>
                {/* 지금 값이 명단에 없는 분류면(명단을 바꿨을 때) 그대로 보여 준다 */}
                {form.categoryFilter &&
                  !categories.some((c) => c.category === form.categoryFilter) && (
                    <option value={form.categoryFilter}>
                      {form.categoryFilter} (이 명단에 없어요)
                    </option>
                  )}
                {categories.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.category} ({formatNumber(c.count)}명)
                  </option>
                ))}
              </ChipSelect>
            ) : (
              <TextField
                value={form.categoryFilter}
                onChange={(e) => set('categoryFilter', e.target.value)}
                placeholder="예: G (명단의 분류 열이 이 값인 사람만)"
              />
            )}
          </Field>
          {editing && (
            <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
              명단이나 분류를 바꾸면, 미리 가져와서 고쳐 둔 선거인 명부는 버리고 확정할 때 새
              명단에서 다시 만들어요.
            </p>
          )}
        </>
      )}
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-2">
      <span className="text-ink-2 text-sm font-semibold">{label}</span>
      {children}
    </label>
  );
}

export namespace ElectorateFields {
  export type Props = {
    form: ElectionForm;
    set: <K extends keyof ElectionForm>(key: K, value: ElectionForm[K]) => void;
    versions: VersionChoice[];
    versionsPending: boolean;
    versionsError: unknown;
    /** 초안을 고치는 중인지 */
    editing: boolean;
    /** 단체 없이 만드는 투표인지 */
    personal: boolean;
    /** 로그인한 모든 사용자로 정해져 있어 바꿀 수 없는지 (단체 없이 만든 초안을 고칠 때) */
    locked: boolean;
    /** 방식을 고른 바로 다음에 보여 줄 것: 선거를 열 단체 */
    children?: ReactNode;
  };
}
