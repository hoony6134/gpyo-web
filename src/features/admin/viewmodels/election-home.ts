import { type ElectorateMode } from '@/features/admin/models';

/** 단체 선택에서 "단체 없이 만들기"의 값 */
export const NO_ORG = 'none';

type OrgOption = { id: string; name: string };

export type ElectionHome = {
  /** 선거를 열 단체. 없으면 단체 없이 만들거나(personal), 단체가 필요한데 없는 것이다 */
  org: string | undefined;
  /** 단체 없이 내 이름으로 만드는지 */
  personal: boolean;
  /** 단체 선택에 보여 줄 것들. 비어 있으면 고를 것이 없어서 선택을 보여 주지 않는다 */
  options: { value: string; label: string }[];
  /** 단체 선택의 지금 값 */
  value: string;
};

/**
 * 새 선거를 어디에서 여는지. 로그인한 모든 사용자가 참여하는 선거는 단체 없이도 만들 수 있고,
 * 선거인 명부를 쓰는 선거는 명부를 관리하는 단체가 꼭 있어야 한다.
 * 단체를 관리하는 사람에게는 단체를 먼저 골라 둔다: 단체의 선거가 모르는 사이에 개인의 투표가 되지 않게.
 */
export function electionHomeOf(
  orgs: OrgOption[],
  picked: string,
  mode: ElectorateMode,
): ElectionHome {
  const open = mode === 'OPEN';
  const personal = open && (picked === NO_ORG || orgs.length === 0);
  const org = personal ? undefined : (orgs.find((o) => o.id === picked) ?? orgs[0])?.id;
  const named = orgs.map((o) => ({ value: o.id, label: o.name }));
  const options = open
    ? [{ value: NO_ORG, label: '단체 없이 만들기' }, ...named]
    : named.length > 1
      ? named
      : [];
  return { org, personal, options, value: personal ? NO_ORG : (org ?? '') };
}

/** 이대로 만들 수 없으면 그 이유. 명부를 쓰는 선거에만 단체가 필요하다. */
export const electionHomeError = (home: ElectionHome): string | null =>
  home.org || home.personal
    ? null
    : '선거인 명부로 투표를 받으려면 단체가 필요해요. 단체를 먼저 만들어 주세요.';
