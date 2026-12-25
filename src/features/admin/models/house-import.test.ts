import { describe, expect, it, vi } from 'vitest';

import { HttpError } from '@/common/lib';

import {
  type ConnectHost,
  HOUSE_MESSAGE_TYPE,
  connectHouse,
  fetchHouseResidents,
  houseConnectUrl,
  houseMessageOrigins,
  oncePerKey,
  parseHouseResidents,
  readHouseMessage,
  toHouseImport,
} from './house-import';

const SITE = 'https://www.gist-house.org';
const ADMIN = 'https://admin.gist-house.org';
const expected = { origins: [SITE, ADMIN], state: 'state-1234' };
const granted = { type: HOUSE_MESSAGE_TYPE, status: 'granted', state: 'state-1234', token: 'tok' };

describe('하우스 사이트 주소', () => {
  it('운영과 스테이징 주소에서는 관리자 화면의 옆 주소까지 받아들인다', () => {
    expect(houseMessageOrigins('https://www.gist-house.org')).toEqual([SITE, ADMIN]);
    expect(houseMessageOrigins('https://stg.gist-house.org/')).toEqual([
      'https://stg.gist-house.org',
      'https://stg.admin.gist-house.org',
    ]);
  });

  it('다른 모양의 주소에서는 옆 주소를 짐작하지 않는다', () => {
    expect(houseMessageOrigins('https://gist-house.vercel.app')).toEqual([
      'https://gist-house.vercel.app',
    ]);
    expect(houseMessageOrigins('https://admin.gist-house.org')).toEqual([ADMIN]);
    expect(houseMessageOrigins('http://127.0.0.1:4601')).toEqual(['http://127.0.0.1:4601']);
    expect(houseMessageOrigins('http://www.localhost:4601')).toEqual(['http://www.localhost:4601']);
    expect(houseMessageOrigins('주소 아님')).toEqual([]);
  });

  it('목록을 직접 적으면 그것만 쓴다', () => {
    expect(
      houseMessageOrigins(SITE, ' http://127.0.0.1:4601/ , http://127.0.0.1:4603, 엉뚱한 값 '),
    ).toEqual(['http://127.0.0.1:4601', 'http://127.0.0.1:4603']);
  });

  it('허용 창의 주소에 이 앱의 출처와 state 를 싣는다', () => {
    expect(houseConnectUrl(SITE, 'https://gpyo.vercel.app', 'abc-123')).toBe(
      'https://www.gist-house.org/admin/connect/gpyo?origin=https%3A%2F%2Fgpyo.vercel.app&state=abc-123',
    );
  });
});

describe('하우스 사이트가 보낸 메시지', () => {
  it('허용이면 확인 값을, 취소면 취소를 읽는다', () => {
    expect(
      readHouseMessage({ origin: SITE, data: { ...granted, expiresIn: 180 } }, expected),
    ).toEqual({ status: 'granted', token: 'tok' });
    expect(readHouseMessage({ origin: ADMIN, data: granted }, expected)).toEqual({
      status: 'granted',
      token: 'tok',
    });
    expect(
      readHouseMessage(
        { origin: SITE, data: { type: HOUSE_MESSAGE_TYPE, status: 'denied', state: 'state-1234' } },
        expected,
      ),
    ).toEqual({ status: 'denied' });
  });

  it('출처가 다르면 버린다', () => {
    for (const origin of [
      'https://evil.example',
      'https://www.gist-house.org.evil.example',
      'http://www.gist-house.org',
      'https://gpyo.vercel.app',
      'null',
      '',
    ])
      expect(readHouseMessage({ origin, data: granted }, expected)).toBeNull();
  });

  it('type 이 다르면 버린다', () => {
    expect(
      readHouseMessage({ origin: SITE, data: { ...granted, type: 'something-else' } }, expected),
    ).toBeNull();
    expect(
      readHouseMessage({ origin: SITE, data: { ...granted, type: undefined } }, expected),
    ).toBe(null);
  });

  it('state 가 다르면 버린다', () => {
    expect(
      readHouseMessage({ origin: SITE, data: { ...granted, state: 'state-9999' } }, expected),
    ).toBeNull();
    expect(
      readHouseMessage({ origin: SITE, data: { ...granted, state: undefined } }, expected),
    ).toBe(null);
    // 기다리는 state 가 없으면 무엇도 받지 않는다
    expect(
      readHouseMessage(
        { origin: SITE, data: { ...granted, state: '' } },
        { origins: expected.origins, state: '' },
      ),
    ).toBeNull();
  });

  it('모양이 다른 메시지는 버린다', () => {
    for (const data of [
      null,
      'granted',
      42,
      { ...granted, token: '' },
      { ...granted, token: 1 },
      { ...granted, status: 'maybe' },
    ])
      expect(readHouseMessage({ origin: SITE, data }, expected)).toBeNull();
  });
});

/** window 를 흉내 낸다: 연 창, 받은 메시지, 시간을 손으로 움직인다. */
function fakeHost(blocked = false) {
  const popup = { closed: false, close: vi.fn(() => void (popup.closed = true)) };
  const listeners = new Set<(e: { origin: string; data: unknown; source?: unknown }) => void>();
  const timers = new Map<number, () => void>();
  let nextId = 1;
  const opened: string[][] = [];
  const host: ConnectHost = {
    location: { origin: 'https://gpyo.vercel.app' },
    open: (...args) => {
      opened.push(args);
      return blocked ? null : popup;
    },
    addEventListener: (_type, fn) => void listeners.add(fn),
    removeEventListener: (_type, fn) => void listeners.delete(fn),
    setInterval: (run) => {
      timers.set(nextId, run);
      return nextId++;
    },
    clearInterval: (id) => void timers.delete(id),
    setTimeout: (run) => {
      const id = nextId++;
      timers.set(id, () => {
        timers.delete(id);
        run();
      });
      return id;
    },
  };
  return {
    host,
    popup,
    opened,
    listeners,
    send: (origin: string, data: unknown, source?: unknown) =>
      [...listeners].forEach((fn) => fn({ origin, data, source })),
    tick: () => [...timers.values()].forEach((run) => run()),
  };
}

const config = { siteUrl: SITE, messageOrigins: [SITE, ADMIN] };
const pending = Symbol('pending');
const settled = <T>(p: Promise<T>) => Promise.race([p, Promise.resolve(pending)]);

describe('허용 창', () => {
  it('noopener 없이 열고, 허용 메시지가 오면 확인 값을 돌려준 뒤 듣기를 그만둔다', async () => {
    const f = fakeHost();
    const { outcome } = connectHouse(f.host, config, 'state-1234');
    expect(f.opened).toHaveLength(1);
    expect(f.opened[0][0]).toBe(
      `${SITE}/admin/connect/gpyo?origin=https%3A%2F%2Fgpyo.vercel.app&state=state-1234`,
    );
    expect(f.opened[0][2]).not.toContain('noopener');
    expect(f.opened[0][2]).not.toContain('noreferrer');
    f.send(ADMIN, granted, f.popup);
    expect(await outcome).toEqual({ status: 'granted', token: 'tok' });
    expect(f.listeners.size).toBe(0);
  });

  it('엉뚱한 출처, 다른 state, 다른 창에서 온 메시지는 없던 것으로 친다', async () => {
    const f = fakeHost();
    const { outcome } = connectHouse(f.host, config, 'state-1234');
    f.send('https://evil.example', granted, f.popup);
    f.send(SITE, { ...granted, state: 'other-state' }, f.popup);
    f.send(SITE, { ...granted, type: 'other' }, f.popup);
    f.send(SITE, granted, { other: 'window' });
    f.send(SITE, granted, null);
    expect(await settled(outcome)).toBe(pending);
    f.send(SITE, { ...granted, status: 'denied', token: undefined }, f.popup);
    expect(await outcome).toEqual({ status: 'denied' });
  });

  it('답 없이 창이 닫히면 닫혔다고 알린다', async () => {
    const f = fakeHost();
    const { outcome } = connectHouse(f.host, config, 'state-1234');
    f.tick();
    expect(await settled(outcome)).toBe(pending);
    f.popup.closed = true;
    f.tick(); // 닫힌 것을 알아챈다
    expect(await settled(outcome)).toBe(pending);
    f.tick(); // 답이 올 틈이 지났다
    expect(await outcome).toEqual({ status: 'closed' });
  });

  it('창이 닫힌 직후에 온 답은 받아들인다', async () => {
    const f = fakeHost();
    const { outcome } = connectHouse(f.host, config, 'state-1234');
    f.popup.closed = true;
    f.tick();
    f.send(SITE, granted, f.popup);
    f.tick();
    expect(await outcome).toEqual({ status: 'granted', token: 'tok' });
  });

  it('창이 열리지 않으면 막혔다고 알리고 아무것도 듣지 않는다', async () => {
    const f = fakeHost(true);
    expect(await connectHouse(f.host, config, 'state-1234').outcome).toEqual({ status: 'blocked' });
    expect(f.listeners.size).toBe(0);
  });

  it('그만두면 창을 닫고, 뒤늦게 온 허용은 쓰지 않는다', async () => {
    const f = fakeHost();
    const { outcome, cancel } = connectHouse(f.host, config, 'state-1234');
    cancel();
    f.send(SITE, granted, f.popup);
    expect(await outcome).toEqual({ status: 'cancelled' });
    expect(f.popup.close).toHaveBeenCalledOnce();
  });

  it('state 를 주지 않으면 매번 새 난수를 쓴다', () => {
    const f = fakeHost();
    connectHouse(f.host, config);
    connectHouse(f.host, config);
    const states = f.opened.map(([url]) => new URL(url).searchParams.get('state') ?? '');
    expect(states[0]).toMatch(/^[A-Za-z0-9._~-]{8,128}$/);
    expect(states[0]).not.toBe(states[1]);
  });
});

const body = {
  batch: { id: 'b1', importedAt: '2026-09-01T00:00:00.000Z' },
  residents: [
    { studentNumber: '20245001', name: '김지스트', house: 'G' },
    { studentNumber: '20245002', name: '나목련', house: null },
    { studentNumber: '20245003', name: '도라지', house: 'C' },
  ],
  counts: { residents: 3, withoutStudentNumber: 2 },
};

describe('명단 받아 오기', () => {
  it('쿠키 없이 Authorization 헤더만 붙여 한 번 부른다', async () => {
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(body));
    const data = await fetchHouseResidents('tok', 'https://api.gist-house.org', fetcher);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.gist-house.org/integrations/gpyo/residents');
    expect(init).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
      credentials: 'omit',
    });
    expect(data.residents).toHaveLength(3);
    expect(data.importedAt).toBe('2026-09-01T00:00:00.000Z');
    expect(data.withoutStudentNumber).toBe(2);
  });

  it('오류는 상태와 코드를 실어 던진다', async () => {
    const fetcher = async () =>
      Response.json(
        { code: 'GPYO_TOKEN_USED', message: '이미 사용한 토큰입니다.' },
        { status: 401 },
      );
    await expect(
      fetchHouseResidents('tok', 'https://api.gist-house.org', fetcher),
    ).rejects.toSatisfy(
      (e) => e instanceof HttpError && e.status === 401 && e.code === 'GPYO_TOKEN_USED',
    );
  });

  it('모양이 다른 응답은 받지 않고, 모르는 하우스는 없는 것으로 읽는다', () => {
    expect(() => parseHouseResidents({ residents: 'none' })).toThrow('읽지 못했어요');
    expect(() => parseHouseResidents({ residents: [{ studentNumber: 20245001 }] })).toThrow(
      '읽지 못했어요',
    );
    expect(
      parseHouseResidents({
        residents: [
          { studentNumber: '1', name: '가', house: 'X', room: 'G315' },
          { studentNumber: '2', name: '나' },
        ],
      }),
    ).toEqual({
      importedAt: null,
      residents: [
        { studentNumber: '1', name: '가', house: null },
        { studentNumber: '2', name: '나', house: null },
      ],
      withoutStudentNumber: 0,
    });
  });

  it('같은 허용으로는 요청이 한 번만 나간다', async () => {
    const run = vi.fn(async (token: string) => `${token}의 명단`);
    const once = oncePerKey(run);
    // 화면이 두 번 그려져 같은 허용으로 두 번 불러도
    const [a, b] = await Promise.all([once('state-1', 'tok-1'), once('state-1', 'tok-1')]);
    expect(run).toHaveBeenCalledOnce();
    expect(a).toBe('tok-1의 명단');
    expect(b).toBe(a);
    // 새로 허용을 받으면 다시 나간다
    await once('state-2', 'tok-2');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('실패한 뒤에도 같은 허용으로 다시 부르지 않는다', async () => {
    const run = vi.fn(async () => Promise.reject(new HttpError(401, 'GPYO_TOKEN_USED', '')));
    const once = oncePerKey(run);
    await expect(once('state-1', 'tok')).rejects.toBeInstanceOf(HttpError);
    await expect(once('state-1', 'tok')).rejects.toBeInstanceOf(HttpError);
    expect(run).toHaveBeenCalledOnce();
  });
});

describe('받은 거주자를 명단의 행으로', () => {
  it('학번, 이름, 분류(하우스)로 바꾸고 하우스를 모르는 사람은 따로 모은다', () => {
    expect(toHouseImport(parseHouseResidents(body))).toEqual({
      rows: [
        { studentId: '20245001', name: '김지스트', category: 'G' },
        { studentId: '20245003', name: '도라지', category: 'C' },
      ],
      importedAt: '2026-09-01T00:00:00.000Z',
      received: 3,
      withoutStudentNumber: 2,
      unknownHouse: [{ studentId: '20245002', name: '나목련' }],
      duplicates: 0,
    });
  });

  it('같은 학번은 한 번만 넣고, 하우스가 적힌 줄을 남긴다', () => {
    const out = toHouseImport({
      importedAt: null,
      withoutStudentNumber: 0,
      residents: [
        { studentNumber: '20245001', name: '김지스트', house: 'G' },
        { studentNumber: '20245001', name: '김지스트', house: 'T' },
        { studentNumber: ' 20245002 ', name: ' 나목련 ', house: null },
        { studentNumber: '20245002', name: '나목련', house: 'I' },
        { studentNumber: '20245003', name: '도라지', house: null },
        { studentNumber: '20245003', name: '도라지', house: null },
        { studentNumber: '  ', name: '학번 없음', house: 'S' },
      ],
    });
    expect(out.rows).toEqual([
      { studentId: '20245001', name: '김지스트', category: 'G' },
      { studentId: '20245002', name: '나목련', category: 'I' },
    ]);
    expect(out.unknownHouse).toEqual([{ studentId: '20245003', name: '도라지' }]);
    expect(out.duplicates).toBe(3);
    expect(out.received).toBe(7);
    expect(out.withoutStudentNumber).toBe(1);
  });

  it('행에는 학번, 이름, 분류 말고는 아무것도 싣지 않는다', () => {
    const out = toHouseImport(
      parseHouseResidents({
        residents: [{ studentNumber: '20245001', name: '김지스트', house: 'G', room: 'G315호' }],
      }),
    );
    expect(out.rows.map((r) => Object.keys(r))).toEqual([['studentId', 'name', 'category']]);
    expect(JSON.stringify(out)).not.toContain('G315');
  });
});
