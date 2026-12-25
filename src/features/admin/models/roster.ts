import { type KnownGroup, type RosterRow, type VersionResult } from './types';

/** 붙여 넣은 줄을 행으로 바꾼다. 한 줄에 "학번, 이름, 메일, 분류" (쉼표나 탭). 빈 줄과 머리글은 건너뛴다. */
export function parseRosterText(text: string): RosterRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/[\t,]/).map((cell) => cell.trim()))
    .filter((cells) => cells[0] && /^\d+$/.test(cells[0]))
    .map(([studentId, name = '', email, category]) => ({
      studentId,
      name,
      ...(email ? { email } : {}),
      ...(category ? { category } : {}),
    }));
}

/** 받아들여지지 않은 행을 CSV 로 만든다(엑셀에서 열리게 BOM 을 붙인다). */
export function rejectedCsv(rejected: VersionResult['rejected']): string {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  return `\uFEFF${['행,사유', ...rejected.map((r) => `${r.row},${cell(r.reason)}`)].join('\r\n')}`;
}

const KEY = 'gpyo.admin.groups';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadKnownGroups(store: Store): KnownGroup[] {
  try {
    const v = JSON.parse(store.getItem(KEY) ?? '[]') as KnownGroup[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function rememberGroup(store: Store, group: Omit<KnownGroup, 'versions'>): KnownGroup[] {
  const list = loadKnownGroups(store);
  if (!list.some((g) => g.id === group.id)) list.unshift({ ...group, versions: [] });
  store.setItem(KEY, JSON.stringify(list));
  return list;
}

export function rememberVersion(store: Store, groupId: string, v: VersionResult): KnownGroup[] {
  const list = loadKnownGroups(store).map((g) =>
    g.id !== groupId
      ? g
      : {
          ...g,
          versions: [
            {
              id: v.id ?? String(v.version),
              version: v.version,
              memberCount: v.memberCount,
              summary: v.summary,
              contentHash: v.contentHash,
            },
            ...g.versions.filter((x) => x.version !== v.version),
          ],
        },
  );
  store.setItem(KEY, JSON.stringify(list));
  return list;
}
