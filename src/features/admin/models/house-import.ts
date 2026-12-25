import { type FetchLike, env, readJson } from '@/common/lib';

import { type RosterRow } from './types';

// 하우스 사이트에서 현재 거주자 명단을 가져온다.
// 하우스 사이트 관리자가 새 창에서 허용하면 한 번만 쓸 수 있는 확인 값(토큰)이 이 창으로 온다.
// 그 값은 이 브라우저의 메모리에만 두고, 하우스 사이트 API 를 한 번 부르는 데에만 쓴다.
// 저장소에 넣지 않고, 기록하지 않고, gpyo-api 로 보내지 않는다.

/** 하우스 사이트가 보내는 메시지의 type */
export const HOUSE_MESSAGE_TYPE = 'gist-house:gpyo-resident-import';

const HOUSES = ['G', 'I', 'S', 'T', 'C'];

export type HouseConfig = {
  /** 허용 창을 여는 하우스 사이트 */
  siteUrl: string;
  /** 명단을 내주는 하우스 사이트 API */
  apiUrl: string;
  /** 메시지를 받아들일 출처 */
  messageOrigins: string[];
};

const originOf = (url: string): string | null => {
  try {
    const { origin } = new URL(url);
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
};

/**
 * 하우스 사이트는 관리자 화면을 옆 주소로 넘기기도 한다: www.… → admin.…, stg.… → stg.admin.…
 * 이 두 모양일 때만 옆 주소를 짐작한다. 다른 주소는 목록을 직접 적어야 한다.
 */
function adminSibling(origin: string): string | null {
  const url = new URL(origin);
  const [first, ...rest] = url.hostname.split('.');
  if (rest.length < 2 || rest[0] === 'admin') return null;
  const port = url.port ? `:${url.port}` : '';
  if (first === 'www') return `${url.protocol}//admin.${rest.join('.')}${port}`;
  if (first === 'stg') return `${url.protocol}//stg.admin.${rest.join('.')}${port}`;
  return null;
}

/** 메시지를 받아들일 출처. 직접 적은 목록(쉼표로 구분)이 있으면 그것만 쓴다. */
export function houseMessageOrigins(siteUrl: string, listed = ''): string[] {
  const explicit = listed.split(',').flatMap((v) => originOf(v.trim()) ?? []);
  if (explicit.length) return [...new Set(explicit)];
  const site = originOf(siteUrl);
  if (!site) return [];
  const sibling = adminSibling(site);
  return sibling ? [site, sibling] : [site];
}

export const houseConfig: HouseConfig = {
  siteUrl: env.house.siteUrl,
  apiUrl: env.house.apiUrl,
  messageOrigins: houseMessageOrigins(env.house.siteUrl, env.house.messageOrigins),
};

/** 허용 창의 주소. origin 은 이 앱의 출처, state 는 이번 요청에만 쓰는 난수다. */
export const houseConnectUrl = (siteUrl: string, origin: string, state: string): string =>
  `${siteUrl}/admin/connect/gpyo?origin=${encodeURIComponent(origin)}&state=${encodeURIComponent(state)}`;

export type HouseAnswer = { status: 'granted'; token: string } | { status: 'denied' };

/**
 * 창에 온 메시지가 우리가 기다리던 답인지 본다. 출처, type, state 가 모두 맞아야 한다.
 * 하나라도 다르면 null 이고, 그런 메시지는 없던 것으로 친다.
 */
export function readHouseMessage(
  event: { origin: string; data: unknown },
  expected: { origins: readonly string[]; state: string },
): HouseAnswer | null {
  if (!expected.state || !expected.origins.includes(event.origin)) return null;
  const data = event.data;
  if (!data || typeof data !== 'object') return null;
  const { type, state, status, token } = data as Record<string, unknown>;
  if (type !== HOUSE_MESSAGE_TYPE || state !== expected.state) return null;
  if (status === 'denied') return { status: 'denied' };
  if (status === 'granted' && typeof token === 'string' && token)
    return { status: 'granted', token };
  return null;
}

export type HouseConnectOutcome =
  | HouseAnswer
  /** closed: 답 없이 창이 닫혔다. blocked: 창이 열리지 않았다. cancelled: 이쪽에서 그만뒀다. */
  | { status: 'closed' | 'blocked' | 'cancelled' };

type PopupLike = { closed: boolean; close: () => void };
type MessageLike = { origin: string; data: unknown; source?: unknown };

/** window 에서 쓰는 것만 추린 것. 시험에서는 흉내 낸 것을 넣는다. */
export type ConnectHost = {
  location: { origin: string };
  open: (url: string, target: string, features: string) => PopupLike | null;
  addEventListener: (type: 'message', listener: (event: MessageLike) => void) => void;
  removeEventListener: (type: 'message', listener: (event: MessageLike) => void) => void;
  setInterval: (run: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
  setTimeout: (run: () => void, ms: number) => number;
};

const CLOSED_POLL_MS = 400;
/** 창은 답을 보내자마자 닫힌다. 닫힌 것을 먼저 알아채도 답이 올 틈을 준다. */
const CLOSED_GRACE_MS = 300;

/**
 * 허용 창을 열고 답을 기다린다. 창은 이 함수 안에서 바로 열리므로, 팝업이 막히지 않게 누르는 순간에 불러야 한다.
 * noopener 는 주지 않는다. 주면 하우스 사이트가 이 창으로 답을 보낼 수 없다.
 */
export function connectHouse(
  host: ConnectHost,
  config: Pick<HouseConfig, 'siteUrl' | 'messageOrigins'>,
  state: string = crypto.randomUUID(),
): { outcome: Promise<HouseConnectOutcome>; cancel: () => void } {
  const popup = host.open(
    houseConnectUrl(config.siteUrl, host.location.origin, state),
    'gpyo-house-import',
    'popup,width=480,height=720',
  );
  if (!popup) return { outcome: Promise.resolve({ status: 'blocked' }), cancel: () => {} };

  let finish: (outcome: HouseConnectOutcome) => void = () => {};
  const outcome = new Promise<HouseConnectOutcome>((resolve) => {
    let done = false;
    const onMessage = (event: MessageLike) => {
      if (event.source !== undefined && event.source !== popup) return;
      const answer = readHouseMessage(event, { origins: config.messageOrigins, state });
      if (answer) finish(answer);
    };
    const poll = host.setInterval(() => {
      if (!popup.closed) return;
      host.clearInterval(poll);
      host.setTimeout(() => finish({ status: 'closed' }), CLOSED_GRACE_MS);
    }, CLOSED_POLL_MS);
    finish = (result) => {
      if (done) return;
      done = true;
      host.removeEventListener('message', onMessage);
      host.clearInterval(poll);
      if (!popup.closed) popup.close();
      resolve(result);
    };
    host.addEventListener('message', onMessage);
  });
  return { outcome, cancel: () => finish({ status: 'cancelled' }) };
}

/** 하우스 사이트 API 가 돌려주는 거주자 한 명. 호실은 응답에 없다. */
export type HouseResident = { studentNumber: string; name: string; house: string | null };

export type HouseResidents = {
  /** 거주 현황이 하우스 사이트에 올라온 때 */
  importedAt: string | null;
  residents: HouseResident[];
  withoutStudentNumber: number;
};

const UNREADABLE = '하우스 사이트가 보낸 명단을 읽지 못했어요.';

export function parseHouseResidents(body: unknown): HouseResidents {
  const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (!Array.isArray(o.residents)) throw new Error(UNREADABLE);
  const batch = (o.batch && typeof o.batch === 'object' ? o.batch : {}) as Record<string, unknown>;
  const counts = (o.counts && typeof o.counts === 'object' ? o.counts : {}) as Record<
    string,
    unknown
  >;
  const without = counts.withoutStudentNumber;
  return {
    importedAt: typeof batch.importedAt === 'string' ? batch.importedAt : null,
    residents: o.residents.map((item: unknown) => {
      const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      if (typeof r.studentNumber !== 'string' || typeof r.name !== 'string')
        throw new Error(UNREADABLE);
      return {
        studentNumber: r.studentNumber,
        name: r.name,
        house: typeof r.house === 'string' && HOUSES.includes(r.house) ? r.house : null,
      };
    }),
    withoutStudentNumber: typeof without === 'number' && without > 0 ? Math.floor(without) : 0,
  };
}

/**
 * 받은 값으로 명단을 한 번 받아 온다. 쿠키나 리퍼러 없이 Authorization 헤더만 붙인다.
 * 값은 한 번 쓰면 끝이므로 실패해도 같은 값으로 다시 부르지 않는다.
 */
export async function fetchHouseResidents(
  token: string,
  apiUrl: string = houseConfig.apiUrl,
  fetcher: FetchLike = (input, init) => fetch(input, init),
): Promise<HouseResidents> {
  const res = await fetcher(`${apiUrl}/integrations/gpyo/residents`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  return parseHouseResidents(await readJson<unknown>(res));
}

/**
 * 같은 열쇠로는 한 번만 실행한다. 다시 부르면 처음의 결과를 그대로 돌려준다.
 * 한 번만 쓸 수 있는 값으로 요청이 두 번 나가지 않게 막는 데 쓴다.
 */
export function oncePerKey<A, T>(run: (arg: A) => Promise<T>) {
  let last: { key: string; result: Promise<T> } | null = null;
  return (key: string, arg: A): Promise<T> => {
    if (last?.key !== key) last = { key, result: run(arg) };
    return last.result;
  };
}

export type HouseImport = {
  /** 명단에 넣을 행: 학번, 이름, 분류에는 하우스 */
  rows: RosterRow[];
  importedAt: string | null;
  /** 하우스 사이트가 보낸 줄 수 */
  received: number;
  /** 학번이 없어서 하우스 사이트가 보내지 않은 거주자 수 */
  withoutStudentNumber: number;
  /** 하우스를 알 수 없어 넣지 않은 거주자 */
  unknownHouse: { studentId: string; name: string }[];
  /** 같은 학번이 또 나와서 한 번만 넣은 줄 수 */
  duplicates: number;
};

/**
 * 받은 거주자를 명단의 행으로 바꾼다. 같은 학번은 한 번만 넣고(하우스가 적힌 줄을 남긴다),
 * 하우스를 알 수 없는 사람은 명단에 넣지 않고 따로 모은다.
 */
export function toHouseImport(data: HouseResidents): HouseImport {
  const byId = new Map<string, HouseResident>();
  let blank = 0;
  let duplicates = 0;
  for (const r of data.residents) {
    const studentNumber = r.studentNumber.trim();
    if (!studentNumber) {
      blank += 1;
      continue;
    }
    const seen = byId.get(studentNumber);
    if (seen) duplicates += 1;
    if (!seen || (seen.house === null && r.house !== null))
      byId.set(studentNumber, { ...r, studentNumber, name: r.name.trim() });
  }
  const rows: RosterRow[] = [];
  const unknownHouse: HouseImport['unknownHouse'] = [];
  for (const r of byId.values()) {
    if (r.house === null) unknownHouse.push({ studentId: r.studentNumber, name: r.name });
    else rows.push({ studentId: r.studentNumber, name: r.name, category: r.house });
  }
  return {
    rows,
    importedAt: data.importedAt,
    received: data.residents.length,
    withoutStudentNumber: data.withoutStudentNumber + blank,
    unknownHouse,
    duplicates,
  };
}
