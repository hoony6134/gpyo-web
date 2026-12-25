import { dayjs } from '@/common/lib';

/** 1월 14일 (목) 오전 8:00 */
export const formatDateTime = (iso: string) => dayjs(iso).format('M월 D일 (dd) A h:mm');
/** 오전 8:00 */
export const formatTime = (iso: string) => dayjs(iso).format('A h:mm');
/** 1월 14일 08:00 */
export const formatShort = (iso: string) => dayjs(iso).format('M월 D일 HH:mm');

/** 오늘이면 "오늘 오후 8:00", 아니면 "1월 15일 (금) 오후 6:00" */
export function formatDeadline(iso: string, now: Date = new Date()): string {
  const d = dayjs(iso);
  return d.isSame(now, 'day') ? `오늘 ${d.format('A h:mm')}` : formatDateTime(iso);
}

/** 1월 14일 (목) 오전 8:00 – 오후 8:00 (같은 날이면 날짜를 한 번만) */
export function formatPeriod(from: string, to: string): string {
  const a = dayjs(from);
  const b = dayjs(to);
  return a.isSame(b, 'day')
    ? `${formatDateTime(from)} – ${b.format('A h:mm')}`
    : `${formatDateTime(from)} – ${formatDateTime(to)}`;
}

/** 7시간 12분 남음 */
export function formatRemaining(iso: string, now: Date = new Date()): string {
  const min = Math.floor((new Date(iso).getTime() - now.getTime()) / 60000);
  if (min <= 0) return '마감됨';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return `${d}일 ${h}시간 남음`;
  if (h > 0) return `${h}시간 ${m}분 남음`;
  return `${m}분 남음`;
}

export const formatNumber = (n: number) => n.toLocaleString('ko-KR');

/** 41 → "41%", 39.84 → "39.8%" */
export function formatPct(pct: number): string {
  const r = Math.round(pct * 10) / 10;
  return `${Number.isInteger(r) ? r : r.toFixed(1)}%`;
}

/** 검증 코드를 4자씩 끊어 보여 준다: 7F3A-91C2-… */
export const formatReceipt = (receipt: string) =>
  (receipt.toUpperCase().match(/.{1,4}/g) ?? []).join('-');

/** 사용자가 붙여 넣은 검증 코드에서 구분자와 공백을 걷어 낸다. */
export const normalizeReceipt = (input: string) => input.replace(/[^0-9a-fA-F]/g, '').toLowerCase();

/** 20245123 → "2024 5•••" */
export function maskStudentId(id: string | null | undefined): string {
  if (!id) return '—';
  return id.length >= 5 ? `${id.slice(0, 4)} ${id.slice(4, 5)}•••` : id;
}
