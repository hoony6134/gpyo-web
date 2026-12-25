import { isHttpError } from '@/common/lib';
import {
  type BlockingElection,
  type GroupDeleteResult,
  type Member,
  ROSTER_TEMPLATES,
  type RosterRow,
  type RosterSource,
  type RosterTemplateId,
  type VersionResult,
  looksLikeHousing,
  parseRosterText,
  templateLabel,
} from '@/features/admin/models';

export { ROSTER_TEMPLATES, templateLabel };
export type { BlockingElection, GroupDeleteResult, RosterTemplateId };

// ── 이름 ──

export const GROUP_NAME_MAX = 100;

/** 서버와 같은 규칙으로 다듬는다: 앞뒤 공백을 떼고 이어진 공백을 하나로. */
export const cleanGroupName = (name: string): string => name.trim().replace(/\s+/g, ' ');

export function groupNameError(name: string, others: string[] = []): string | null {
  const clean = cleanGroupName(name);
  const length = [...clean].length;
  if (length < 1) return '명단 이름을 적어 주세요.';
  if (length > GROUP_NAME_MAX) return `명단 이름은 ${GROUP_NAME_MAX}자까지 적을 수 있어요.`;
  if (others.includes(clean)) return '같은 이름의 명단이 이미 있어요.';
  return null;
}

// ── 삭제 ──

/** 삭제 버튼은 명단 이름을 그대로 적어야 켜진다. */
export const deleteConfirmed = (typed: string, name: string): boolean =>
  typed.trim() !== '' && typed.trim() === name.trim();

/** 삭제 확인 창에 적는 말: 몇 명이 있는지, 무엇이 지워지는지, 되돌릴 수 없다는 것. */
export function deleteSummary(check: GroupDeleteResult): string[] {
  const n = (v: number) => v.toLocaleString('ko-KR');
  const lines = [
    check.versions === 0
      ? '아직 올린 명단이 없는 빈 묶음이에요.'
      : `이 명단에는 ${n(check.memberCount)}명이 있어요. 버전 ${n(check.versions)}개에 저장된 학번과 이름 ${n(check.memberRows)}줄이 모두 지워져요.`,
  ];
  if (check.detachedElections > 0)
    lines.push(
      `이 명단으로 치르고 끝난 선거 ${n(check.detachedElections)}개의 선거인 명부와 결과는 그대로 남아요.`,
    );
  if (check.revokedGrants > 0)
    lines.push(`이 명단에만 준 권한 ${n(check.revokedGrants)}건도 함께 거둬요.`);
  lines.push('삭제하면 되돌릴 수 없어요.');
  return lines;
}

/** 409 ROSTER_IN_USE 에 실려 온, 삭제를 막는 선거들. 다른 오류면 null */
export function blockingElections(e: unknown): BlockingElection[] | null {
  if (!isHttpError(e, 409, 'ROSTER_IN_USE')) return null;
  const list = e.details.elections;
  if (!Array.isArray(list)) return [];
  return list.flatMap((x: unknown) => {
    const o = (x ?? {}) as Record<string, unknown>;
    if (typeof o.id !== 'string' || typeof o.title !== 'string') return [];
    return [
      {
        id: o.id,
        title: o.title,
        status: typeof o.status === 'string' ? o.status : '',
        reason: o.reason === 'DRAFT' ? 'DRAFT' : 'IN_PROGRESS',
      } satisfies BlockingElection,
    ];
  });
}

export const blockingReason = (e: BlockingElection): string =>
  e.reason === 'DRAFT'
    ? '초안이 이 명단을 쓰고 있어요. 초안이 다른 명단을 쓰도록 바꿔 주세요.'
    : '확정한 선거예요. 결과를 공표한 뒤에 지울 수 있어요.';

// ── 양식 ──

/** auto: 머리글을 보고 서버가 고른다 */
export type TemplateChoice = 'auto' | RosterTemplateId;
/** rows: 하우스 사이트에서 가져와 이미 행으로 나뉜 명단 */
export type RosterDraft = { file: File } | { text: string } | { rows: RosterRow[] };

/** 서버로 보낼 모양. 붙여 넣은 글은 기본 양식이면 여기서 행으로 나누고, 호실배정표면 글 그대로 보낸다. */
export function sourceOf(draft: RosterDraft, choice: TemplateChoice): RosterSource {
  if ('rows' in draft) {
    if (draft.rows.length === 0) throw new Error('명단에 넣을 사람이 없어요.');
    return { rows: draft.rows };
  }
  const template = choice === 'auto' ? undefined : choice;
  if ('file' in draft) return { file: draft.file, ...(template ? { template } : {}) };
  if (choice === 'housing' || (choice === 'auto' && looksLikeHousing(draft.text)))
    return { text: draft.text, template: 'housing' };
  const rows: RosterRow[] = parseRosterText(draft.text);
  if (rows.length === 0)
    throw new Error('읽을 수 있는 줄이 없어요. 학번으로 시작하는 줄을 넣어 주세요.');
  return { rows };
}

/** 올리기 오류를 풀어 쓴다. 고른 양식과 머리글이 맞지 않으면 맞아 보이는 양식을 알려 준다. */
export function uploadErrorMessage(e: unknown): string | null {
  if (!isHttpError(e, 400, 'ROSTER_HEADER_NOT_FOUND')) return null;
  const detected = e.details.detected;
  if (detected === 'standard' || detected === 'housing')
    return `고른 양식과 머리글이 맞지 않아요. '${templateLabel(detected)}' 양식으로 보여요. 양식을 바꿔서 다시 확인해 주세요.`;
  return '머리글 행을 찾지 못했어요. 머리글까지 함께 넣었는지, 양식을 맞게 골랐는지 확인해 주세요.';
}

// ── 미리 보기 ──

/** 분류별 인원을 한 줄로. 분류가 하나도 없으면 null */
export function categoryLine(categories: VersionResult['categories']): string | null {
  if (!categories.some((c) => c.category !== null)) return null;
  return categories
    .map((c) => `${c.category ?? '분류 없음'} ${c.count.toLocaleString('ko-KR')}명`)
    .join(', ');
}

/** 메일 열 없이 다시 올려서 메일이 지워지는 경우의 안내. 해당 없으면 null */
export const emailClearedNotice = (changes: VersionResult['changes']): string | null =>
  changes.emailCleared > 0
    ? `이번에 올린 명단에는 메일이 없어요. 저장하면 ${changes.emailCleared.toLocaleString('ko-KR')}명의 메일이 지워져요. 메일이 없어도 투표에는 문제가 없어요.`
    : null;

/** 거부된 줄이 어디인지: 호실이 있으면 호실, 없으면 행 번호 */
export const rejectedWhere = (r: { row: number; label?: string }): string =>
  r.label ?? `${r.row}행`;

/** 사유 앞에 붙어 온 호실은 따로 보여 주므로 뗀다. */
export const rejectedMessage = (r: { label?: string; message: string }): string =>
  r.label && r.message.startsWith(`${r.label}: `) ? r.message.slice(r.label.length + 2) : r.message;

// ── 명단 표 ──

/** 메일 열은 한 명이라도 메일이 있을 때만 보여 준다. */
export const hasEmail = (members: Pick<Member, 'email'>[]): boolean =>
  members.some((m) => !!m.email);

/** 검색은 가린 학번이 아니라 원래 학번으로 한다. */
export function filterMembers<T extends Pick<Member, 'studentId' | 'name'>>(
  members: T[],
  query: string,
): T[] {
  const q = query.trim();
  return q ? members.filter((m) => m.studentId.includes(q) || m.name.includes(q)) : members;
}
