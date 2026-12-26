// render-check 의 '하우스 사이트에서 가져오기' 부분.
// 하우스 사이트와 하우스 사이트 API 를 앱과 다른 출처의 진짜 서버로 띄운다. 그래서 새 창 열기,
// 창 사이의 postMessage, 다른 출처로 가는 요청(CORS 사전 요청과 CSP 포함)이 브라우저에서 실제로 돈다.
// 흉내 낸 응답의 모양은 하우스 사이트 API 문서의 "Integrations — 선거관리시스템 (gpyo) resident import" 와 같다.
const http = require('node:http');

const MESSAGE_TYPE = 'gist-house:gpyo-resident-import';

/** 하우스 사이트 API 가 돌려주는 현재 거주자. 이름과 학번은 지어낸 것이다. 호실은 응답에 없다. */
const RESIDENTS = [
  ['20225005', '정첨단', 'C'],
  ['20235006', '한누리', null],
  ['20245001', '김지스트', 'G'],
  ['20245002', '나목련', 'G'],
  // 같은 학번이 두 호실에 있으면 두 번 나온다
  ['20245003', '도라지', 'T'],
  ['20245003', '도라지', 'T'],
  ['20245007', '서은하', 'I'],
  ['20245008', '문바다', 'S'],
].map(([studentNumber, name, house]) => ({ studentNumber, name, house }));

/** 앱이 gpyo-api 로 올려야 하는 행: 겹친 학번은 한 번, 하우스를 모르는 사람은 빼고 */
const EXPECTED_ROWS = [
  ['20225005', '정첨단', 'C'],
  ['20245001', '김지스트', 'G'],
  ['20245002', '나목련', 'G'],
  ['20245003', '도라지', 'T'],
  ['20245007', '서은하', 'I'],
  ['20245008', '문바다', 'S'],
].map(([studentId, name, category]) => ({ studentId, name, category }));

const listen = (server, port) =>
  new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));

/**
 * 가짜 하우스 사이트. 출처가 넷이다:
 *   site  - 앱이 여는 주소. 관리자 화면으로 넘긴다(운영의 www → admin 과 같다)
 *   admin - 동의 화면. 허용하면 한 번만 쓸 수 있는 값을 만들어 연 창으로 보낸다
 *   api   - 그 값으로 거주자 명단을 한 번 내준다. 앱의 출처에만 CORS 를 연다
 *   evil  - 받아들이면 안 되는 출처. 허용 메시지를 꾸며 보낸다
 */
async function houseServers({ port, web }) {
  const origins = {
    site: `http://127.0.0.1:${port}`,
    admin: `http://127.0.0.1:${port + 1}`,
    api: `http://127.0.0.1:${port + 2}`,
    evil: `http://127.0.0.1:${port + 3}`,
  };
  const state = {
    /** consent: 동의 화면을 보여 준다. forge: 받아들이면 안 되는 출처로 넘어가 꾸민 메시지를 보낸다 */
    mode: 'consent',
    /** 다음 명단 요청에 돌려줄 오류 [status, body] */
    fail: null,
    /** 명단 응답을 붙잡아 둔다. release() 를 부르면 보낸다 */
    hold: false,
    release: () => {},
  };
  const tokens = new Map();
  const log = [];
  const html = (res, body) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="ko"><meta charset="utf-8" />${body}</html>`);
  };

  const site = http.createServer((req, res) => {
    const url = new URL(req.url, origins.site);
    res.writeHead(302, { location: `${origins.admin}${url.pathname}${url.search}` });
    res.end();
  });

  const admin = http.createServer((req, res) => {
    const url = new URL(req.url, origins.admin);
    if (url.pathname === '/issue' && req.method === 'POST') {
      const token = `house-import-token-${tokens.size + 1}-${Math.random().toString(36).slice(2)}`;
      tokens.set(token, { origin: url.searchParams.get('origin'), used: 0 });
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ token, expiresIn: 180 }));
    }
    if (url.pathname !== '/admin/connect/gpyo') {
      res.writeHead(404);
      return res.end();
    }
    if (state.mode === 'forge') {
      res.writeHead(302, { location: `${origins.evil}/forge${url.search}` });
      return res.end();
    }
    return html(
      res,
      `<title>선거관리시스템으로 명단 보내기</title>
<body style="font-family: sans-serif; padding: 24px">
<h1 style="font-size: 20px">선거관리시스템으로 거주자 명단을 보낼까요?</h1>
<p>현재 거주자의 학번, 이름, 하우스를 한 번 보내요.</p>
<button id="allow">허용</button> <button id="deny">취소</button>
<p id="note"></p>
<script>
  const q = new URLSearchParams(location.search);
  const origin = q.get('origin');
  const send = (message) => {
    if (!window.opener) {
      document.getElementById('note').textContent = '연 창을 찾을 수 없어요';
      return;
    }
    window.opener.postMessage({ type: '${MESSAGE_TYPE}', state: q.get('state'), ...message }, origin);
    window.close();
  };
  document.getElementById('deny').onclick = () => send({ status: 'denied' });
  document.getElementById('allow').onclick = async () => {
    const r = await fetch('/issue?origin=' + encodeURIComponent(origin), { method: 'POST' });
    send({ status: 'granted', ...(await r.json()) });
  };
</script>
</body>`,
    );
  });

  const api = http.createServer(async (req, res) => {
    const url = new URL(req.url, origins.api);
    // 선거관리시스템의 출처에만, 이 경로에만 연다. 쿠키는 받지 않는다.
    const cors = {
      'access-control-allow-origin': web,
      'access-control-allow-headers': 'authorization',
      'access-control-allow-methods': 'GET',
      vary: 'Origin',
    };
    const json = (status, body) => {
      res.writeHead(status, {
        ...cors,
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      res.end(JSON.stringify(body));
    };
    if (url.pathname !== '/integrations/gpyo/residents') {
      res.writeHead(404);
      return res.end();
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    log.push({ method: req.method, path: url.pathname, headers: req.headers, token });
    if (state.hold) await new Promise((ok) => (state.release = ok));
    const issued = tokens.get(token);
    if (!issued)
      return json(401, {
        statusCode: 401,
        message: 'Invalid or expired token',
        error: 'Unauthorized',
      });
    issued.used += 1;
    if (issued.used > 1)
      return json(401, { code: 'GPYO_TOKEN_USED', message: '이미 사용한 토큰입니다.' });
    if (req.headers.origin !== issued.origin)
      return json(403, {
        code: 'GPYO_ORIGIN_NOT_ALLOWED',
        message: '허용되지 않은 origin 입니다.',
      });
    if (state.fail) {
      const [status, body] = state.fail;
      state.fail = null;
      return json(status, body);
    }
    return json(200, {
      batch: { id: 'batch-2026-2', importedAt: '2026-09-01T00:00:00.000Z' },
      residents: RESIDENTS,
      counts: { residents: RESIDENTS.length, withoutStudentNumber: 2 },
    });
  });

  // 연 창을 아는 다른 출처가 state 까지 알아냈다고 치고, 허용 메시지를 꾸며 보낸다
  const evil = http.createServer((req, res) =>
    html(
      res,
      `<title>보내는 중</title>
<body><p>다른 출처의 화면</p>
<script>
  const state = new URLSearchParams(location.search).get('state');
  const forged = { type: '${MESSAGE_TYPE}', status: 'granted', state, token: 'forged-token', expiresIn: 180 };
  window.opener.postMessage(forged, '*');
  window.opener.postMessage({ ...forged, status: 'denied' }, '*');
  document.title = '보냈음';
</script>
</body>`,
    ),
  );

  const servers = [
    await listen(site, port),
    await listen(admin, port + 1),
    await listen(api, port + 2),
    await listen(evil, port + 3),
  ];
  return {
    origins,
    state,
    tokens,
    log,
    /** 빌드에 넣을 값. 앱이 여는 주소는 site 이고, 답은 넘어간 admin 에서 온다 */
    env: {
      VITE_HOUSE_SITE_URL: origins.site,
      VITE_HOUSE_API_URL: origins.api,
      VITE_HOUSE_MESSAGE_ORIGINS: `${origins.site},${origins.admin}`,
    },
    close: () => servers.forEach((s) => s.close()),
  };
}

/**
 * 가짜 gpyo-api 의 명단 올리기 가운데, 행을 그대로 받은 경우. 받은 행으로 결과를 만든다.
 * 켜 두었을 때만 맡고, 아니면 본 스크립트의 정해진 응답이 나간다.
 */
function houseBackend({ group, versions, now }) {
  const state = { active: false };
  function api(method, path, body, query) {
    if (!state.active || path !== '/groups/g1/versions' || method !== 'POST') return null;
    if (!Array.isArray(body.rows)) return null;
    const counts = new Map();
    for (const r of body.rows)
      counts.set(r.category ?? null, (counts.get(r.category ?? null) ?? 0) + 1);
    const result = {
      version: group.latestVersion + 1,
      versionId: `gv${group.latestVersion + 1}`,
      memberCount: body.rows.length,
      summary: `+${body.rows.length - 2}, −1280`,
      changes: { added: body.rows.length - 2, removed: 1280, changed: 2, emailCleared: 0 },
      contentHash: 'cd'.repeat(32),
      rejected: [],
      template: 'standard',
      detected: null,
      rooms: null,
      categories: [...counts]
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => String(a.category).localeCompare(String(b.category))),
    };
    if (query.get('dryRun') === 'true') return [201, { ...result, version: null, versionId: null }];
    group.latestVersion = result.version;
    versions.unshift({
      id: result.versionId,
      version: result.version,
      source: 'UPLOAD',
      fileName: null,
      memberCount: result.memberCount,
      contentHash: result.contentHash,
      summary: result.summary,
      createdAt: now.toISOString(),
    });
    return [201, result];
  }
  return { api, state };
}

/** 앱을 내주는 서버가 새 창을 연 뒤에도 그 창과 이어져 있게 하는 헤더를 주는가 */
async function checkOpenerPolicy({ web, problems }) {
  const policy = (await fetch(`${web}/admin/roster`)).headers.get('cross-origin-opener-policy');
  if (policy !== 'same-origin-allow-popups')
    problems.push(
      `[house] Cross-Origin-Opener-Policy 가 ${policy} 예요. 새 창의 답을 받을 수 없어요`,
    );
}

/**
 * 하우스 사이트에서 가져오기: 안내, 취소, 창 닫기, 꾸민 메시지, 오류, 허용 → 미리 보기 → 저장, 팝업 막힘.
 * 끝에서 한 번 쓰는 값이 gpyo-api 로 가는 요청이나 저장소에 남지 않았는지 본다.
 */
async function houseScenario({ context, page, go, shot, problems, backends, house, label, web }) {
  const bad = (msg) => problems.push(`[house] ${label}: ${msg}`);
  // 이 화면 폭에서 나간 명단 요청만 센다
  const logStart = house.log.length;
  const residentCalls = () => house.log.slice(logStart).filter((c) => c.method === 'GET');
  const posts = () =>
    backends.log.filter((c) => c.path === '/v1/groups/g1/versions' && c.method === 'POST');
  backends.house.state.active = true;
  house.state.mode = 'consent';
  const tokensBefore = new Set(house.tokens.keys());

  await go(page, '/admin/roster');
  await page.getByRole('heading', { name: '2026-2 하우스 거주자', level: 1 }).waitFor();
  const entry = page.getByRole('button', { name: '하우스 사이트에서 가져오기' });
  await entry.click();
  const card = page.locator('section', {
    has: page.getByRole('heading', { name: '하우스 사이트에서 가져오기' }),
  });
  await card.getByText('호실은 받지 않아요.').waitFor();
  await card.getByText('하우스 사이트 관리자 계정이 필요해요.').waitFor();
  await card.getByText('선거관리시스템 서버로는 보내지 않아요.').waitFor();
  if ((await card.textContent()).includes('·')) bad('안내에 가운뎃점이 있어요');
  await shot(page, `house-${label}-01-intro`);

  /** 버튼을 눌러 허용 창을 연다. 창은 site 로 열려 admin 으로 넘어간다 */
  const openPopup = async (name) => {
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      card.getByRole('button', { name }).click(),
    ]);
    return popup;
  };
  const consent = async (popup) => {
    await popup.getByRole('button', { name: '허용' }).waitFor();
    if (new URL(popup.url()).origin !== house.origins.admin) bad(`허용 창의 주소: ${popup.url()}`);
    const q = new URL(popup.url()).searchParams;
    if (q.get('origin') !== web) bad(`허용 창에 넘긴 origin: ${q.get('origin')}`);
    if (!/^[A-Za-z0-9._~-]{8,128}$/.test(q.get('state') ?? ''))
      bad(`허용 창에 넘긴 state: ${q.get('state')}`);
    if (!(await popup.evaluate(() => !!window.opener)))
      bad('새 창에서 연 창(window.opener)이 끊겼어요');
    return q.get('state');
  };

  // 취소: 하우스 사이트에서 허용하지 않으면 아무것도 가져오지 않는다
  let popup = await openPopup('하우스 사이트 열기');
  const firstState = await consent(popup);
  await card.getByText('허용을 기다리고 있어요.').waitFor();
  await shot(page, `house-${label}-02-waiting`);
  // 이 버튼은 누르는 즉시 창을 닫는다. 누른 것을 확인하기 전에 창이 닫혀도 실패로 보지 않는다.
  await popup
    .getByRole('button', { name: '취소' })
    .click()
    .catch((err) => {
      if (!popup.isClosed()) throw err;
    });
  await card.getByText('하우스 사이트에서 허용하지 않았어요.').waitFor();
  if (!popup.isClosed()) await popup.waitForEvent('close');
  await shot(page, `house-${label}-03-denied`);

  // 창을 그냥 닫으면 메시지가 오지 않는다. 닫힌 것을 알아챈다. state 는 열 때마다 새로 만든다.
  popup = await openPopup('하우스 사이트 다시 열기');
  if ((await consent(popup)) === firstState) bad('state 를 다시 썼어요');
  await popup.close();
  await card.getByText('허용하기 전에 창이 닫혔어요.').waitFor();
  await shot(page, `house-${label}-04-closed`);

  // 받아들이면 안 되는 출처가 맞는 state 로 허용과 취소를 꾸며 보내도 기다리던 그대로다
  house.state.mode = 'forge';
  popup = await openPopup('하우스 사이트 다시 열기');
  await popup.waitForFunction(() => document.title === '보냈음');
  if (new URL(popup.url()).origin !== house.origins.evil) bad(`꾸민 창의 주소: ${popup.url()}`);
  await page.waitForTimeout(700);
  if (!(await card.getByText('허용을 기다리고 있어요.').isVisible()))
    bad('다른 출처가 보낸 메시지를 받아들였어요');
  if (residentCalls().length) bad('다른 출처가 보낸 값으로 명단을 요청했어요');
  // 이쪽에서 취소하면 창도 닫는다
  const closing = popup.waitForEvent('close');
  await card.getByRole('button', { name: '취소' }).click();
  await closing;
  if (await card.count()) bad('취소했는데 카드가 남아 있어요');
  house.state.mode = 'consent';

  // 오류: 하우스 사이트가 거절하면 까닭을 풀어 쓴다. 받아 오는 동안에는 자리를 잡아 둔다.
  await entry.click();
  house.state.fail = [401, { code: 'GPYO_TOKEN_USED', message: '이미 사용한 토큰입니다.' }];
  house.state.hold = true;
  popup = await openPopup('하우스 사이트 열기');
  await consent(popup);
  await popup.getByRole('button', { name: '허용' }).click();
  await card.getByText('명단을 받아 오는 중이에요.').waitFor();
  if (!(await card.locator('[aria-busy="true"]').count()))
    bad('받아 오는 동안의 자리 표시가 없어요');
  house.state.hold = false;
  house.state.release();
  await card.getByText('이 허용으로는 명단을 이미 한 번 받았어요.').waitFor();
  if (residentCalls().length !== 1) bad(`거절된 뒤에 다시 요청했어요: ${residentCalls().length}번`);
  await shot(page, `house-${label}-05-error`);

  // 허용: 명단을 한 번 받아 오고, 곧바로 저장하지 않는 미리 보기가 뜬다
  const before = { residents: residentCalls().length, posts: posts().length };
  popup = await openPopup('하우스 사이트 다시 열기');
  await consent(popup);
  await popup.getByRole('button', { name: '허용' }).click();
  await page.getByText('저장하면 이렇게 돼요').waitFor();
  await card
    .getByText('하우스 사이트에 2026년 9월 1일에 올라온 거주 현황에서 현재 거주자 8명을 받았어요.')
    .waitFor();
  await card.getByText('학번이 없는 거주자 2명은 빠졌어요.').waitFor();
  await card.getByText('같은 학번이 두 번 나온 1명은 한 번만 넣었어요.').waitFor();
  await card.getByText('하우스를 알 수 없는 거주자 1명은 명단에 넣지 않았어요.').waitFor();
  await card.getByText('20235006 한누리').waitFor();
  await page.getByText('C 1명, G 2명, I 1명, S 1명, T 1명').waitFor();
  await page.getByText('하우스 사이트에서 가져온 명단이에요.').waitFor();
  await page.waitForTimeout(500);
  const fetched = residentCalls().slice(before.residents);
  if (fetched.length !== 1) bad(`명단 요청은 한 번이어야 해요: ${fetched.length}번`);
  const sent = fetched[0]?.headers ?? {};
  if (!house.tokens.has(fetched[0]?.token) || house.tokens.get(fetched[0]?.token).used !== 1)
    bad('받은 값을 한 번만 쓰지 않았어요');
  if (sent.origin !== web) bad(`명단 요청의 Origin: ${sent.origin}`);
  if ('cookie' in sent || 'referer' in sent)
    bad(`명단 요청에 쿠키나 리퍼러가 붙었어요: ${Object.keys(sent).join(', ')}`);
  let uploads = posts().slice(before.posts);
  if (uploads.length !== 1 || uploads[0].query !== 'dryRun=true')
    bad(
      `미리 보기는 저장하지 않는 요청 한 번이어야 해요: ${uploads.map((c) => c.query).join('|')}`,
    );
  if (JSON.stringify(uploads[0]?.body) !== JSON.stringify({ rows: EXPECTED_ROWS }))
    bad(`올린 행이 달라요: ${JSON.stringify(uploads[0]?.body)}`);
  await shot(page, `house-${label}-06-preview`);

  // 저장: 관리자가 눌러야 새 버전이 된다. 미리 본 것과 같은 행을 올린다.
  await card.getByRole('button', { name: /^v\d+로 저장$/ }).click();
  await page.getByText(/^v\d+로 저장했어요$/).waitFor();
  uploads = posts().slice(before.posts);
  if (uploads.map((c) => c.query).join('|') !== 'dryRun=true|')
    bad(`미리 보기 뒤에 저장이 한 번 가야 해요: ${uploads.map((c) => c.query).join('|')}`);
  if (JSON.stringify(uploads[1]?.body) !== JSON.stringify({ rows: EXPECTED_ROWS }))
    bad('저장한 행이 미리 본 행과 달라요');
  if (residentCalls().length !== before.residents + 1) bad('저장하면서 명단을 다시 요청했어요');
  await shot(page, `house-${label}-07-saved`);

  // 한 번 쓰는 값은 메모리에만 있다: gpyo-api 와 투표함으로 간 요청에도, 저장소에도, 주소에도 없다
  const tokens = [...house.tokens.keys()].filter((t) => !tokensBefore.has(t));
  if (tokens.length !== 2) bad(`받은 값의 수: ${tokens.length}`);
  const leaked = (text) =>
    [...tokens, 'house-import-token', 'forged-token'].some((t) => text.includes(t));
  if (leaked(JSON.stringify(backends.log))) bad('하우스 사이트에서 받은 값이 gpyo 서버로 갔어요');
  const kept = await page.evaluate(async () =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      (await indexedDB.databases()).map((d) => d.name),
      document.cookie,
      location.href,
    ]),
  );
  if (leaked(kept) || leaked(JSON.stringify(await context.cookies())))
    bad('하우스 사이트에서 받은 값이 저장소에 남았어요');
  if (/호실|room/i.test(JSON.stringify(posts().slice(before.posts))))
    bad('gpyo-api 로 호실 정보가 갔어요');

  // 팝업이 막힌 브라우저: 창이 열리지 않으면 그렇게 알린다 (window.open 이 null 을 돌려주게 해서 흉내 낸다)
  const blocked = await context.newPage();
  await blocked.addInitScript(() => {
    window.open = () => null;
  });
  await go(blocked, '/admin/roster');
  await blocked.getByRole('button', { name: '하우스 사이트에서 가져오기' }).click();
  await blocked.getByRole('button', { name: '하우스 사이트 열기' }).click();
  await blocked.getByText('새 창이 열리지 않았어요.').waitFor();
  await shot(blocked, `house-${label}-08-blocked`);
  await blocked.close();

  backends.house.state.active = false;
}

module.exports = { houseServers, houseBackend, houseScenario, checkOpenerPolicy };
