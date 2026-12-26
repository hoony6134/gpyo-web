import { describe, expect, it } from 'vitest';

import { HttpError } from '@/common/lib';

import {
  houseErrorMessage,
  houseImportLines,
  houseStopMessage,
  unknownHouseNotice,
} from './house-import';
import { sourceOf } from './roster-admin';

const err = (status: number, code = 'UNKNOWN') => new HttpError(status, code, '서버가 한 말');

describe('하우스 사이트 오류 안내', () => {
  it('코드마다 무엇을 하면 되는지 알려 준다', () => {
    expect(houseErrorMessage(err(401, 'GPYO_TOKEN_USED'))).toContain('이미 한 번 받았어요');
    expect(houseErrorMessage(err(401))).toContain('처음부터 다시 해 주세요');
    expect(houseErrorMessage(err(403, 'GPYO_ORIGIN_NOT_ALLOWED'))).toContain(
      '이 주소의 선거관리시스템에는 명단을 내주지 않아요',
    );
    expect(houseErrorMessage(err(403))).toContain('관리자 권한이 없어요');
    expect(houseErrorMessage(err(400, 'RESIDENCY_NO_BATCH'))).toContain('거주 현황이 아직 없어요');
    expect(houseErrorMessage(err(429))).toContain('요청이 너무 잦아요');
    expect(houseErrorMessage(err(503, 'GPYO_IMPORT_DISABLED'))).toContain('꺼져 있어요');
  });

  it('모르는 오류와 연결 실패도 풀어 쓰고, 서버가 한 말은 옮기지 않는다', () => {
    expect(houseErrorMessage(err(500))).toBe(
      '하우스 사이트에서 명단을 받지 못했어요. 잠시 후 다시 해 주세요.',
    );
    expect(houseErrorMessage(new TypeError('Failed to fetch'))).toContain('연결하지 못했어요');
    expect(houseErrorMessage(new Error('하우스 사이트가 보낸 명단을 읽지 못했어요.'))).toBe(
      '하우스 사이트가 보낸 명단을 읽지 못했어요.',
    );
    for (const e of [err(401), err(403), err(400, 'RESIDENCY_NO_BATCH'), err(429), err(503)])
      expect(houseErrorMessage(e)).not.toContain('서버가 한 말');
  });

  it('허용을 받지 못한 까닭을 알려 준다', () => {
    expect(houseStopMessage('denied')).toContain('허용하지 않았어요');
    expect(houseStopMessage('closed')).toContain('창이 닫혔어요');
    expect(houseStopMessage('blocked')).toContain('팝업을 허용');
  });
});

describe('받아 온 명단 안내', () => {
  const data = {
    rows: [{ studentId: '20245001', name: '김지스트', category: 'G' }],
    importedAt: '2026-09-01T00:00:00.000Z',
    received: 1284,
    withoutStudentNumber: 3,
    unknownHouse: [{ studentId: '20245002', name: '나목련' }],
    duplicates: 2,
  };

  it('언제 올라온 거주 현황인지와 빠진 사람 수를 적는다', () => {
    const lines = houseImportLines(data);
    expect(lines[0]).toMatch(
      /^하우스 사이트에 2026년 (8월 31일|9월 1일)에 올라온 거주 현황에서 현재 거주자 1,284명을 받았어요\.$/,
    );
    expect(lines.slice(1)).toEqual([
      '학번이 없는 거주자 3명은 빠졌어요.',
      '같은 학번이 두 번 나온 2명은 한 번만 넣었어요.',
    ]);
    expect(unknownHouseNotice(data)).toBe('하우스를 알 수 없는 거주자 1명은 명단에 넣지 않았어요.');
  });

  it('빠진 사람이 없으면 그 줄은 없고, 날짜를 모르면 날짜 없이 적는다', () => {
    const clean = { ...data, importedAt: null, withoutStudentNumber: 0, duplicates: 0 };
    expect(houseImportLines(clean)).toEqual(['하우스 사이트에서 현재 거주자 1,284명을 받았어요.']);
    expect(houseImportLines({ ...clean, importedAt: '날짜 아님' })).toHaveLength(1);
    expect(unknownHouseNotice({ ...data, unknownHouse: [] })).toBeNull();
  });

  it('가져온 행은 기본 양식의 행 그대로 올린다', () => {
    expect(sourceOf({ rows: data.rows }, 'standard')).toEqual({ rows: data.rows });
    expect(() => sourceOf({ rows: [] }, 'standard')).toThrow('명단에 넣을 사람이 없어요');
  });
});
