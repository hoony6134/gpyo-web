import { type RejectedRow, type RosterRow, type RosterTemplateId } from './types';

/**
 * 붙여 넣은 줄을 행으로 바꾼다. 한 줄에 "학번, 이름" (쉼표나 탭). 빈 줄과 머리글은 건너뛴다.
 * 그 뒤의 칸은 있으면 읽는다: @ 가 든 칸은 메일, 아닌 칸은 분류. 그래서 "학번, 이름, 분류" 도 "학번, 이름, 메일, 분류" 도 된다.
 */
export function parseRosterText(text: string): RosterRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/[\t,]/).map((cell) => cell.trim()))
    .filter((cells) => cells[0] && /^\d+$/.test(cells[0]))
    .map(([studentId, name = '', ...rest]) => {
      const extra = rest.filter(Boolean);
      const email = extra.find((cell) => cell.includes('@'));
      const category = extra.find((cell) => !cell.includes('@'));
      return { studentId, name, ...(email ? { email } : {}), ...(category ? { category } : {}) };
    });
}

/** 고를 수 있는 명단 양식. 서버(gpyo-api 의 rosters/templates.ts)와 같은 id 를 쓴다. */
export const ROSTER_TEMPLATES: {
  id: RosterTemplateId;
  label: string;
  description: string;
  help: string;
}[] = [
  {
    id: 'standard',
    label: '기본',
    description: '학번과 이름이 한 줄에 한 명씩 있는 표',
    help: '머리글에 학번과 이름 열이 있으면 돼요. 분류 열이 있으면 함께 읽어요. 메일 열은 있어도 되지만 없어도 괜찮아요.',
  },
  {
    id: 'housing',
    label: '하우스 거주자',
    description: '호실마다 한 줄인 호실배정표',
    help: '머리글에 동, 호실, G/I/S/T, 거주현황 열이 있는 표예요. 거주현황 칸에 이름(학번)으로 적힌 사람을 한 명씩 읽고, 분류에는 하우스를 넣어요. C동은 C 하우스로 읽어요. 동과 호실은 저장하지 않아요.',
  },
];

export const templateLabel = (id: RosterTemplateId): string =>
  ROSTER_TEMPLATES.find((t) => t.id === id)?.label ?? id;

/** 붙여 넣은 글이 호실배정표로 보이는가 (머리글에 거주현황이 있다) */
export const looksLikeHousing = (text: string): boolean =>
  text.split(/\r?\n/, 10).some((line) => /(^|[\t,])\s*거주\s*현황\s*([\t,]|$)/.test(line));

/** 받아들여지지 않은 행을 CSV 로 만든다(엑셀에서 열리게 BOM 을 붙인다). */
export function rejectedCsv(rejected: Pick<RejectedRow, 'row' | 'message'>[]): string {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  return `\uFEFF${['행,사유', ...rejected.map((r) => `${r.row},${cell(r.message)}`)].join('\r\n')}`;
}

/** 학번 여러 개를 쉼표·공백·줄바꿈으로 나눠 읽는다. 겹치는 것은 한 번만. */
export function parseStudentIds(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))];
}
