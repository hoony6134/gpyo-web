import { type RejectedRow, type RosterRow } from './types';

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
export function rejectedCsv(rejected: Pick<RejectedRow, 'row' | 'message'>[]): string {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  return `\uFEFF${['행,사유', ...rejected.map((r) => `${r.row},${cell(r.message)}`)].join('\r\n')}`;
}

/** 학번 여러 개를 쉼표·공백·줄바꿈으로 나눠 읽는다. 겹치는 것은 한 번만. */
export function parseStudentIds(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))];
}
