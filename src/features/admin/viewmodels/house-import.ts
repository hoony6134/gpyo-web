import { dayjs, isHttpError } from '@/common/lib';
import { type HouseImport } from '@/features/admin/models';

export type { HouseImport };

/** 답을 받지 못하고 끝난 까닭 */
export type HouseStopReason = 'denied' | 'closed' | 'blocked';

export const houseStopMessage = (reason: HouseStopReason): string =>
  ({
    denied: '하우스 사이트에서 허용하지 않았어요. 명단은 가져오지 않았어요.',
    closed: '허용하기 전에 창이 닫혔어요. 다시 열어서 허용까지 눌러 주세요.',
    blocked: '새 창이 열리지 않았어요. 브라우저에서 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.',
  })[reason];

/** 하우스 사이트 API 의 오류를 풀어 쓴다. 한 번 받은 허용은 다시 쓸 수 없으므로 늘 처음부터 다시 하게 안내한다. */
export function houseErrorMessage(e: unknown): string {
  if (isHttpError(e, 401, 'GPYO_TOKEN_USED'))
    return '이 허용으로는 명단을 이미 한 번 받았어요. 다시 받으려면 하우스 사이트에서 한 번 더 허용해 주세요.';
  if (isHttpError(e, 401))
    return '허용한 뒤 시간이 너무 지났거나 하우스 사이트에서 로그아웃했어요. 처음부터 다시 해 주세요.';
  if (isHttpError(e, 403, 'GPYO_ORIGIN_NOT_ALLOWED'))
    return '하우스 사이트가 이 주소의 전자투표시스템에는 명단을 내주지 않아요. 하우스 사이트 관리자에게 알려 주세요.';
  if (isHttpError(e, 403))
    return '허용한 계정에 하우스 사이트 관리자 권한이 없어요. 관리자 계정으로 다시 해 주세요.';
  if (isHttpError(e, 400, 'RESIDENCY_NO_BATCH'))
    return '하우스 사이트에 올라온 거주 현황이 아직 없어요. 하우스 사이트에 거주 현황을 먼저 올려 주세요.';
  if (isHttpError(e, 429)) return '요청이 너무 잦아요. 1분쯤 뒤에 다시 해 주세요.';
  if (isHttpError(e, 503))
    return '하우스 사이트에서 전자투표시스템으로 명단을 내주는 기능이 꺼져 있어요. 하우스 사이트 관리자에게 알려 주세요.';
  if (isHttpError(e)) return '하우스 사이트에서 명단을 받지 못했어요. 잠시 후 다시 해 주세요.';
  if (e instanceof TypeError) return '하우스 사이트에 연결하지 못했어요. 잠시 후 다시 해 주세요.';
  if (e instanceof Error && e.message) return e.message;
  return '하우스 사이트에서 명단을 받지 못했어요. 잠시 후 다시 해 주세요.';
}

const n = (v: number) => v.toLocaleString('ko-KR');

/** 받아 온 명단을 풀어 쓴 줄들: 언제 올라온 거주 현황인지, 몇 명인지, 빠지거나 줄어든 사람이 몇 명인지 */
export function houseImportLines(data: HouseImport): string[] {
  const when = data.importedAt && dayjs(data.importedAt).isValid() ? data.importedAt : null;
  const lines = [
    when
      ? `하우스 사이트에 ${dayjs(when).format('YYYY년 M월 D일')}에 올라온 거주 현황에서 현재 거주자 ${n(data.received)}명을 받았어요.`
      : `하우스 사이트에서 현재 거주자 ${n(data.received)}명을 받았어요.`,
  ];
  if (data.withoutStudentNumber > 0)
    lines.push(`학번이 없는 거주자 ${n(data.withoutStudentNumber)}명은 빠졌어요.`);
  if (data.duplicates > 0)
    lines.push(`같은 학번이 두 번 나온 ${n(data.duplicates)}명은 한 번만 넣었어요.`);
  return lines;
}

/** 하우스를 알 수 없어 넣지 않은 사람이 있을 때의 안내. 없으면 null */
export const unknownHouseNotice = (data: HouseImport): string | null =>
  data.unknownHouse.length > 0
    ? `하우스를 알 수 없는 거주자 ${n(data.unknownHouse.length)}명은 명단에 넣지 않았어요.`
    : null;
