// 화면 점검: 프로덕션 빌드를 띄우고, gpyo-api 와 gpyo-box 를 흉내 낸 응답으로 주요 화면을 찍는다.
//
//   node scripts/render-check.cjs [결과 폴더]        (기본: .render-check)
//   node scripts/render-check.cjs --no-build [폴더]  (이미 만든 dist 를 그대로 쓴다)
//
// 응답 모양은 gpyo-api · gpyo-box 가 실제로 돌려주는 것과 같게 맞춘다(gpyo-docs/API.md).
// 흉내 낸 백엔드는 진짜 발급 키로 은닉 서명을 하고 진짜 검증 함수로 표를 받는다(gpyo-crypto).
// 찍으면서 함께 확인하는 것:
//   - 가로로 넘치는 화면이 없는가
//   - CSP 위반이나 콘솔 오류가 없는가
//   - 투표함으로 가는 요청에 Authorization 헤더·쿠키가 없는가
//   - 서비스 워커가 앱 셸만 담고, 다른 출처 요청은 건드리지 않는가
// Playwright 와 Chromium 이 깔려 있어야 한다. 스크린숏은 커밋하지 않는다.
const { spawnSync } = require('node:child_process');
const { createReadStream, existsSync, mkdirSync, readFileSync, statSync } = require('node:fs');
const http = require('node:http');
const { extname, join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const { chromium } = require('playwright');

const {
  checkOpenerPolicy,
  houseBackend,
  houseScenario,
  houseServers,
} = require('./render-check-house.cjs');
const { rosterBackend, rosterScenario } = require('./render-check-roster.cjs');

const root = resolve(__dirname, '..');
const args = process.argv.slice(2);
const noBuild = args.includes('--no-build');
const out = resolve(args.find((a) => !a.startsWith('--')) ?? join(root, '.render-check'));
// 다른 점검과 겹치지 않게 포트를 바꿀 수 있다: RENDER_CHECK_PORT=4391 node scripts/render-check.cjs
const PORT = Number(process.env.RENDER_CHECK_PORT) || 4179;
const WEB = `http://localhost:${PORT}`;
const API = 'https://api.gpyo.test/v1';
const BOX_ORIGIN = 'https://box.gpyo.test';
const BOX = `${BOX_ORIGIN}/v1`;
const NOW = new Date('2027-01-14T12:48:00+09:00');
// 후보의 참고 자료가 가리키는 바깥 사이트. 새 탭으로만 열리고, 앱이 직접 불러오지는 않는다.
const MATERIALS = 'https://materials.gpyo.test';
const SESSION = {
  token: 'render-check-session',
  user: { id: 'u1', name: '김지스트', email: 'gist@gm.gist.ac.kr', studentId: '20245001' },
};

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain',
};

function serve() {
  const dist = join(root, 'dist');
  // 배포에서 모든 응답에 붙는 헤더(vercel.json)를 여기서도 붙인다. 새 창과의 연결을 정하는 헤더가 들어 있다.
  const deployed = Object.fromEntries(
    JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
      .headers.filter((h) => h.source === '/(.*)')
      .flatMap((h) => h.headers.map(({ key, value }) => [key, value])),
  );
  const server = http.createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, WEB).pathname);
    let file = join(dist, path);
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory())
      file = join(dist, 'index.html'); // SPA
    res.writeHead(200, {
      ...deployed,
      'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
    });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(PORT, () => ok(server)));
}

/** 진짜 암호 연산으로 도는 가짜 gpyo-api + gpyo-box */
async function fakeBackends() {
  const C = await import(pathToFileURL(join(root, 'node_modules/gpyo-crypto/dist/index.js')).href);
  const hex = (b) => Buffer.from(b).toString('hex');
  const unhex = (s) => new Uint8Array(Buffer.from(s, 'hex'));
  const iso = (h, m = 0) => new Date(NOW.getTime() + (h * 60 + m) * 60000).toISOString();
  const rules = {
    quorum: { enabled: true, turnoutPct: 33 },
    extension: { enabled: false, max: 0 },
    allowEarlyClose: true,
    errorLimitPct: 10,
    revote: false,
    abstain: true,
    showQuorumProgress: true,
  };

  const elections = new Map();
  async function make(id, title, status, opensAt, closesAt, options, extra = {}) {
    const issuer = await C.token.generateIssuerKey(2048);
    const trustees = [0, 1, 2].map((i) => C.trusteeKeygen(id, i));
    const election = {
      id,
      title,
      // extra.contests 를 주면 그대로 쓴다(순위 선택 문항처럼 설정이 붙는 선거)
      contests: extra.contests ?? [{ title: extra.question ?? '', options }],
      issuerKey: { n: issuer.n.toString(16), e: issuer.e.toString(16) },
      trustees: trustees.map((t) => t.pub),
      allowRevote: false,
    };
    const e = {
      id,
      title,
      status,
      opensAt,
      closesAt,
      election,
      issuer,
      trustees,
      board: { format: 'gpyo-board/v1', election, entries: [], tally: null },
      issued: new Set(),
      eligible: true,
      canManage: true,
      // 로그인한 사람(u1)의 위원 순번. 위원이 아니면 null
      trusteeIndex: null,
      keys: new Set([0, 1, 2]),
      decrypted: new Set(),
      turnoutVisibility: 'ELECTORATE',
      electorate: 312,
      votedBase: 0,
      // 선택지 순서대로 붙인 참고 자료 (gpyo-api 의 Option.detail.materials)
      materials: [],
      ...extra,
    };
    elections.set(id, e);
    return e;
  }
  const accept = (e, body) => {
    if (!C.checkToken(e.election, body.token, body.signature))
      return [403, { code: 'BAD_TOKEN', message: '투표권이 유효하지 않아요.' }];
    if (e.board.entries.some((x) => x.token === body.token))
      return [409, { code: 'TOKEN_USED', message: '이미 쓴 투표권이에요.' }];
    C.checkBallot(e.election, C.electionKey(e.election).h, body.token, body.ballot);
    const receipt = C.receiptOf(body.ballot);
    const prev = e.board.entries.length
      ? e.board.entries[e.board.entries.length - 1].chainHash
      : C.genesis(e.id);
    const chainHash = C.chainNext(prev, body.token, 0, receipt);
    e.board.entries.push({
      token: body.token,
      signature: body.signature,
      revision: 0,
      ballot: body.ballot,
      receipt,
      chainHash,
    });
    return [200, { receipt, revision: 0, chainHash }];
  };
  /** 유권자 한 명이 끝까지 투표한 것처럼 표를 넣는다. choices 는 문항별 선택(순위 선택이면 순위 배열) */
  const castAs = (e, choice) => castAll(e, [choice]);
  const castAll = (e, choices) => {
    const token = C.newToken();
    const msg = C.tokenMessage(e.id, token);
    const pk = C.issuerKey(e.election);
    const { blinded, inv } = C.token.blind(pk, msg);
    const signature = hex(C.token.finalize(pk, msg, C.token.blindSign(e.issuer, blinded), inv));
    return accept(e, {
      token,
      signature,
      ballot: C.castVote(e.election, token, choices).ballot,
    })[1].receipt;
  };

  const g = await make(
    'e-g16',
    '제16대 G하우스장 선거',
    'OPEN',
    iso(-4, -48),
    iso(7, 12),
    ['김하늘', '박바다', '기권'],
    {
      question: '하우스장으로 누구를 선택하시겠어요?',
      votedBase: 127,
      materials: [
        [
          { kind: 'POLICY', title: '정책자료집', url: `${MATERIALS}/haneul/policy.pdf` },
          { kind: 'POSTER', title: '김하늘 선거 포스터', url: `${MATERIALS}/haneul/poster.png` },
        ],
        [
          { kind: 'POLICY', title: '박바다 정책자료집', url: `${MATERIALS}/bada/policy.pdf` },
          { kind: 'OTHER', title: '공약 소개 영상', url: `${MATERIALS}/bada/video` },
        ],
      ],
    },
  );
  await make(
    'e-rule',
    '하우스연합회 운영세칙 개정 투표',
    'OPEN',
    iso(-3),
    iso(29, 12),
    ['찬성', '반대', '기권'],
    {
      turnoutVisibility: 'NONE',
      electorate: 1283,
      votedBase: 510,
      materials: [
        [
          { kind: 'OTHER', title: '운영세칙 개정안 전문', url: `${MATERIALS}/rule/draft.pdf` },
          {
            kind: 'OTHER',
            title: '개정 전후 비교표와 개정 이유를 정리한 설명 자료 (하우스연합회 운영위원회)',
            url: `${MATERIALS}/rule/compare.pdf`,
          },
        ],
      ],
    },
  );
  await make('e-wing', 'WING 회장 선거', 'FROZEN', iso(140), iso(152), ['이산', '정들', '기권'], {
    turnoutVisibility: 'PUBLIC',
  });
  await make('e-small', '동아리 회칙 개정 투표', 'OPEN', iso(-2), iso(5), ['찬성', '반대'], {
    turnoutVisibility: 'PUBLIC',
    electorate: 24,
    votedBase: 9,
  });
  const c15 = await make(
    'e-c15',
    '제15대 C하우스장 선거',
    'PUBLISHED',
    iso(-990),
    iso(-978),
    ['김하늘', '박바다', '기권'],
    { electorate: 96, turnoutVisibility: 'PUBLIC' },
  );
  const closed = await make(
    'e-t16',
    '제16대 T하우스장 선거',
    'CLOSED',
    iso(-30),
    iso(-18),
    ['한오룡', '서무등', '기권'],
    { electorate: 290, trusteeIndex: 2 },
  );
  // 초안: 위원 공개키를 모으는 중. 확정 전이라 선거 정의(election)가 아직 없다.
  await make('e-i16', '제16대 I하우스장 선거', 'DRAFT', iso(20), iso(32), ['나목련', '기권'], {
    trusteeIndex: 1,
    keys: new Set([0]),
    electorate: 274,
  });
  // ── 순위 선택 ──
  const rankedContest = (title, options, more = {}) => ({
    title,
    options,
    type: 'ranked',
    depth: 2,
    allowBlank: true,
    denominator: 'continuing',
    tieBreak: 'stop',
    ...more,
  });
  const slate = ['김하늘', '박바다', '이산들', '최구름'];
  // 진행 중: 후보 4명, 기권 허용, 후보마다 참고 자료
  const sc40 = await make('e-sc40', '제40대 총학생회장단 선거', 'OPEN', iso(-5), iso(31), slate, {
    contests: [rankedContest('총학생회장단으로 누구를 뽑으시겠어요?', slate)],
    types: ['RANKED'],
    electorate: 1283,
    votedBase: 402,
    materials: slate.map((name, i) => [
      { kind: 'POLICY', title: `${name} 정책자료집`, url: `${MATERIALS}/sc40/${i}/policy.pdf` },
    ]),
  });
  const decryptAll = (e) => {
    e.board.tally = C.assembleTally(
      e.board,
      e.trustees.map((t, i) => C.trusteeDecrypt(e.board, i, t.x)),
    );
    e.decrypted = new Set([0, 1, 2]);
  };
  // 공표됨: 3단계 만에 당선자가 나온다. 게시판은 다섯 건씩 나눠 준다.
  const sc39 = await make(
    'e-sc39',
    '제39대 총학생회장단 선거',
    'PUBLISHED',
    iso(-9000),
    iso(-8988),
    slate,
    {
      contests: [rankedContest('총학생회장단', slate)],
      types: ['RANKED'],
      electorate: 30,
      turnoutVisibility: 'PUBLIC',
      pageSize: 5,
    },
  );
  const sc39Ballots = [
    [0, 1],
    [0, 2],
    [0],
    [0, 3],
    [1, 0],
    [1, 2],
    [1],
    [2, 1],
    [2, 1],
    [2, 3],
    [3, 1],
    [],
  ];
  for (const b of sc39Ballots) castAll(sc39, [b]);
  sc39.issued = new Set(sc39Ballots.map((_, i) => `sc39-${i}`));
  decryptAll(sc39);
  // 개표는 했지만 공표 전: 가장 적은 표가 같아 선거관리 기구의 결정이 필요하다
  const trio = ['김하늘', '박바다', '이산들'];
  const cl7 = await make(
    'e-cl7',
    '제7대 동아리연합회장 선거',
    'TALLIED',
    iso(-60),
    iso(-48),
    trio,
    {
      contests: [rankedContest('동아리연합회장', trio, { allowBlank: false })],
      types: ['RANKED'],
      electorate: 8,
      tieOrder: null,
    },
  );
  const cl7Ballots = [
    [0, 1],
    [0, 2],
    [1, 0],
    [2, 1],
  ];
  for (const b of cl7Ballots) castAll(cl7, [b]);
  cl7.issued = new Set(cl7Ballots.map((_, i) => `cl7-${i}`));
  decryptAll(cl7);
  /** gpyo-api 가 결과에 싣는 문항별 요약. 순위 선택 문항에는 단계별 결과와 동률을 푼 순서가 붙는다 */
  const outcomeContests = (e) =>
    e.board.tally.counts.map((row, k) => {
      const c = e.election.contests[k];
      const total = row.reduce((a, b) => a + b, 0);
      if (c.type === 'ranked') {
        const out = C.rankedOutcome(c, row, e.tieOrder ? { order: e.tieOrder } : {});
        return {
          title: c.title,
          type: 'ranked',
          total,
          leading: out.status === 'elected' ? [out.winner] : out.tied,
          tie: out.status === 'tie',
          margin: 0,
          ranked: {
            ...out,
            tuples: C.contestShape(c).tuples,
            denominator: c.denominator,
            tieBreak: c.tieBreak,
            order: e.tieOrder ?? null,
          },
        };
      }
      const sorted = [...row].sort((a, b) => b - a);
      const leading = row.flatMap((n, i) => (n === sorted[0] ? [i] : []));
      return {
        title: c.title,
        total,
        leading,
        tie: leading.length > 1,
        margin: sorted[0] - (sorted[1] ?? 0),
      };
    });

  const picks = [...Array(41).fill(0), ...Array(24).fill(1), ...Array(3).fill(2)];
  const c15Receipts = picks.map((p) => castAs(c15, p));
  c15.issued = new Set(picks.map((_, i) => `past-${i}`));
  c15.board.tally = C.assembleTally(
    c15.board,
    c15.trustees.map((t, i) => C.trusteeDecrypt(c15.board, i, t.x)),
  );
  c15.decrypted = new Set([0, 1, 2]);
  for (let i = 0; i < 6; i++) castAs(closed, i % 3);
  closed.issued = new Set(['a', 'b', 'c', 'd', 'e', 'f']);
  closed.votedBase = 180;
  closed.decrypted = new Set([0]);

  const materialsOf = (e, i) => e.materials[i] ?? [];
  const rankedSettings = (c) => ({
    depth: c.depth,
    allowBlank: c.allowBlank,
    denominator: c.denominator,
    tieBreak: c.tieBreak,
  });
  const voted = (e) => e.votedBase + e.issued.size;
  // 선거를 연 단체. 대부분 확인된 단체이고, 하나는 확인 전이다.
  const orgOf = (e) =>
    e.id === 'e-wing'
      ? { name: 'WING', verified: false }
      : { name: '하우스연합회', verified: true };
  const summary = (e) => ({
    id: e.id,
    title: e.title,
    org: orgOf(e),
    status: e.status,
    opensAt: e.opensAt,
    closesAt: e.closesAt,
    eligible: e.eligible,
    tokenIssuedAt: e.issued.has(SESSION.token) ? NOW.toISOString() : null,
    trustee: e.trusteeIndex !== null,
    canManage: e.canManage,
  });
  const turnout = (e) => {
    const pct = Math.round((voted(e) / e.electorate) * 1000) / 10;
    return {
      ...(e.electorate >= 30 ? { electorate: e.electorate, voted: voted(e) } : {}),
      pct,
      quorumPct: 33,
      quorumMet: pct >= 33,
      status: e.status,
      closesAt: e.closesAt,
      updatedAt: iso(0, -8),
    };
  };
  const members = [
    ['20245001', '김지스트', 'G'],
    ['20235002', '이과기', 'G'],
    ['20255003', '박원', 'I'],
    ['20245004', '최광주', 'S'],
    ['20225005', '정첨단', 'T'],
    ['20255006', '한오룡', 'C'],
  ].map(([studentId, name, category]) => ({
    studentId,
    name,
    email: `${studentId}@gm.gist.ac.kr`,
    category,
  }));
  const trusteeNames = ['이선관', '박공정', '김지스트'];
  const trusteeUser = (e, index) => (index === e.trusteeIndex ? 'u1' : `t${index}`);
  const group = { id: 'g1', orgId: 'org1', name: '2026-2 하우스 거주자', latestVersion: 3 };
  const versions = [3, 2, 1].map((version) => ({
    id: `gv${version}`,
    version,
    source: 'UPLOAD',
    fileName: `거주자명단_v${version}.csv`,
    memberCount: 1271 + version,
    contentHash: `${version}`.repeat(64),
    summary: version === 1 ? '+1272, −0' : '+3, −2',
    createdAt: iso(-24 * (10 - version)),
  }));
  const upload = () => ({
    version: group.latestVersion + 1,
    versionId: `gv${group.latestVersion + 1}`,
    memberCount: 1283,
    summary: '+12, −4',
    changes: { added: 12, removed: 4, changed: 2, emailCleared: 0 },
    template: 'standard',
    detected: 'standard',
    rooms: null,
    categories: ['C', 'G', 'I', 'S', 'T'].map((category, i) => ({ category, count: 255 + i })),
    contentHash: 'c0ffee'.repeat(10) + 'beef',
    rejected: [
      { row: 214, reason: 'INVALID_STUDENT_ID', message: '학부생 학번 형식이 아닙니다.' },
      { row: 588, reason: 'DUPLICATE_STUDENT_ID', message: '같은 학번이 앞에 이미 있습니다.' },
      { row: 901, reason: 'MISSING_NAME', message: '이름이 비어 있습니다.' },
    ],
  });
  const notFound = [404, { code: 'NOT_FOUND', message: '찾을 수 없어요.' }];

  // 이의신청과 수동 승인 (gpyo-api 의 src/requests). mine: 로그인한 사람(u1)이 선거마다 낸 가장 최근 신청
  const reviewItem = (id, e, applicant, kind, reason, createdAt, decision = {}) => ({
    id,
    kind,
    reason,
    status: 'PENDING',
    createdAt,
    decidedAt: null,
    note: null,
    electionId: e.id,
    electionTitle: e.title,
    electionStatus: e.status,
    closesAt: e.closesAt,
    applicant,
    mine: false,
    approvable: e.status === 'OPEN' || e.status === 'FROZEN',
    decidedBy: null,
    ...decision,
  });
  const person = (studentId, name) => ({ name, studentId, email: `${studentId}@gm.gist.ac.kr` });
  const requests = {
    mine: new Map(),
    inbox: [
      reviewItem(
        'rq1',
        g,
        person('20255017', '윤새봄'),
        'NOT_ON_ROSTER',
        '1월 5일에 G하우스로 입사했어요. 입사 확인서는 하우스 사무실에 냈어요.',
        iso(-2, -10),
      ),
      reviewItem(
        'rq2',
        g,
        person('20235044', '남궁하늘바다'),
        'WRONG_CATEGORY',
        '지난 학기에 I하우스에서 G하우스로 옮겼는데 명단에는 아직 I하우스로 되어 있는 것 같아요.\n방은 G동 412호예요.',
        iso(-1, -25),
      ),
      reviewItem('rq3', g, person('20245090', '도하람'), 'OTHER', '복학했어요.', iso(-3), {
        status: 'APPROVED',
        approvable: false,
        decidedAt: iso(-2, -40),
        note: '복학 확인했어요.',
        decidedBy: '이선관',
      }),
      reviewItem('rq4', g, person('20225031', '모은결'), 'NOT_ON_ROSTER', '넣어 주세요.', iso(-4), {
        status: 'REJECTED',
        approvable: false,
        decidedAt: iso(-3, -30),
        note: 'G하우스 거주자 명단에 없어요. 소속 하우스 선거를 확인해 주세요.',
        decidedBy: '이선관',
      }),
      reviewItem(
        'rq5',
        closed,
        person('20255061', '선우진'),
        'NOT_ON_ROSTER',
        '명부에 없다고 나와요.',
        iso(-19),
      ),
    ],
  };
  // ── 개표 위원의 키 보관소 (gpyo-api 와 같은 규칙) ──
  // 서버는 암호문과 잠금 수단의 공개 정보만 받는다. 여기서도 열어 보지 못한다.
  const vault = { passkey: null, phrase: null, rows: [], puts: [], bodies: [] };
  const vaultGens = () => ({
    passkeyGen: vault.passkey ? vault.passkey.gen : 0,
    phraseGen: vault.phrase ? vault.phrase.gen : 0,
  });
  const registeredKey = (e) =>
    e.trusteeIndex !== null && e.keys.has(e.trusteeIndex)
      ? e.election.trustees[e.trusteeIndex].h
      : null;
  const vaultView = () => ({
    format: 'gpyo-key-vault/v1',
    passkey: vault.passkey,
    phrase: vault.phrase,
    escrows: vault.rows.map((x) => {
      const e = elections.get(x.electionId);
      return {
        electionId: x.electionId,
        title: e.title,
        status: e.status,
        index: x.index,
        h: x.h,
        registered: registeredKey(e) === x.h,
        passkey: !!x.passkey,
        passkeyVerifiedAt: x.passkeyVerifiedAt,
        phraseVerifiedAt: x.phraseVerifiedAt,
        updatedAt: x.updatedAt,
      };
    }),
  });
  const vaultChanged = (expect) => {
    const g = vaultGens();
    return !expect || expect.passkeyGen !== g.passkeyGen || expect.phraseGen !== g.phraseGen
      ? [409, { code: 'VAULT_CHANGED', message: '보관소가 다른 곳에서 바뀌었습니다.' }]
      : null;
  };
  function vaultApi(method, path, body, query) {
    let r;
    if (!path.startsWith('/me/key-vault') && !/\/trustees\/me\/escrow/.test(path)) return null;
    if (method !== 'GET') vault.bodies.push(JSON.stringify(body));
    if (path === '/me/key-vault' && method === 'GET') return [200, vaultView()];
    if (path === '/me/key-vault/escrows' && method === 'GET') return [200, vault.rows];
    if (path === '/me/key-vault' && method === 'PUT') {
      vault.puts.push(body);
      const changed = vaultChanged(body.expect);
      if (changed) return changed;
      const hasPasskey = !!vault.passkey || !!body.passkey;
      if ((!vault.phrase && !body.phrase) || hasPasskey !== !!body.phraseTag)
        return [400, { code: 'PHRASE_TAG_REQUIRED', message: '요청 값이 올바르지 않습니다.' }];
      const complete =
        body.escrows.length === vault.rows.length &&
        vault.rows.every((x) => {
          const g = body.escrows.find((b) => b.electionId === x.electionId && b.h === x.h);
          return g && !!g.passkey === !!body.passkey && !!g.phrase === !!body.phrase;
        });
      if (!complete)
        return [422, { code: 'REWRAP_INCOMPLETE', message: '전부 다시 감싸서 내야 합니다.' }];
      for (const x of vault.rows) {
        const g = body.escrows.find((b) => b.electionId === x.electionId && b.h === x.h);
        if (g.passkey) Object.assign(x, { passkey: g.passkey, passkeyVerifiedAt: null });
        if (g.phrase) Object.assign(x, { phrase: g.phrase, phraseVerifiedAt: null });
      }
      const g = vaultGens();
      if (body.passkey)
        vault.passkey = { ...body.passkey, gen: g.passkeyGen + 1, setAt: NOW.toISOString() };
      vault.phrase = {
        publicKey: body.phrase ? body.phrase.publicKey : vault.phrase.publicKey,
        gen: g.phraseGen + (body.phrase ? 1 : 0),
        setAt: body.phrase ? NOW.toISOString() : vault.phrase.setAt,
        tag: body.phraseTag ?? null,
      };
      return [200, vaultView()];
    }
    if ((r = path.match(/^\/elections\/([^/]+)\/trustees\/me\/escrow(\/verified)?$/))) {
      const e = elections.get(r[1]);
      if (!e) return notFound;
      if (e.trusteeIndex === null)
        return [403, { code: 'NOT_TRUSTEE', message: '이 선거의 개표 위원이 아닙니다.' }];
      const mine = vault.rows.filter((x) => x.electionId === e.id);
      const find = (h) => mine.find((x) => x.h === (h ?? registeredKey(e) ?? x.h));
      const missing = [404, { code: 'ESCROW_NOT_FOUND', message: '맡겨 둔 키가 없습니다.' }];
      if (r[2] && method === 'POST') {
        const row = find(body.h);
        if (!row) return missing;
        row[body.factor === 'passkey' ? 'passkeyVerifiedAt' : 'phraseVerifiedAt'] =
          NOW.toISOString();
        return [200, row];
      }
      if (!r[2] && method === 'GET')
        return find(query.get('h') ?? undefined)
          ? [200, find(query.get('h') ?? undefined)]
          : missing;
      if (!r[2] && method === 'PUT') {
        if (!vault.phrase)
          return [409, { code: 'VAULT_NOT_SET', message: '먼저 키 보관을 준비해 주세요.' }];
        const changed = vaultChanged(body.expect);
        if (changed) return changed;
        if (!!vault.passkey !== !!body.passkey || !body.phrase)
          return [
            400,
            { code: 'WRAP_MISMATCH', message: '등록된 잠금 수단 전부로 감싸서 내야 합니다.' },
          ];
        if (e.status !== 'DRAFT') {
          if (mine.length)
            return [
              409,
              { code: 'ESCROW_READ_ONLY', message: '확정된 선거의 보관분은 바꿀 수 없습니다.' },
            ];
          if (registeredKey(e) !== body.h)
            return [
              409,
              {
                code: 'ESCROW_KEY_MISMATCH',
                message: '이 선거에 등록된 공개키의 키만 맡길 수 있습니다.',
              },
            ];
        }
        const row = {
          format: 'gpyo-trustee-escrow/v1',
          electionId: e.id,
          index: e.trusteeIndex,
          h: body.h,
          passkey: body.passkey ?? null,
          phrase: body.phrase,
          passkeyVerifiedAt: null,
          phraseVerifiedAt: null,
          updatedAt: NOW.toISOString(),
        };
        vault.rows = vault.rows.filter(
          (x) => x.electionId !== e.id || (x.h !== body.h && x.h === registeredKey(e)),
        );
        vault.rows.push(row);
        return [200, row];
      }
    }
    return notFound;
  }

  function requestsApi(method, path, body) {
    let r;
    if (path === '/eligibility-requests' && method === 'GET') return [200, requests.inbox];
    if (
      (r = path.match(
        /^\/elections\/([^/]+)\/eligibility-requests(?:\/([^/]+))?(?:\/(approve|reject))?$/,
      ))
    ) {
      const e = elections.get(r[1]);
      if (!e) return notFound;
      const mine = requests.mine.get(e.id) ?? null;
      if (r[2] === 'me' && method === 'GET') {
        const open = e.status === 'OPEN' || e.status === 'FROZEN';
        const blockedBy = e.eligible
          ? 'ALREADY_ELIGIBLE'
          : !open
            ? 'REQUESTS_CLOSED'
            : mine?.status === 'PENDING'
              ? 'REQUEST_PENDING'
              : null;
        return [
          200,
          {
            electionTitle: e.title,
            status: e.status,
            eligible: e.eligible,
            canRequest: blockedBy === null,
            blockedBy,
            deadline: e.closesAt,
            request: mine,
          },
        ];
      }
      if (!r[2] && method === 'POST') {
        if (mine?.status === 'PENDING')
          return [409, { code: 'REQUEST_PENDING', message: '이미 접수된 신청이 있습니다.' }];
        const created = {
          id: `rq-me-${e.id}`,
          kind: body.kind ?? 'NOT_ON_ROSTER',
          reason: body.reason,
          status: 'PENDING',
          createdAt: NOW.toISOString(),
          decidedAt: null,
          note: null,
        };
        requests.mine.set(e.id, created);
        return [201, created];
      }
      const item = requests.inbox.find((x) => x.id === r[2] && x.electionId === e.id);
      if (item && r[3] && method === 'POST') {
        if (item.status !== 'PENDING')
          return [409, { code: 'REQUEST_ALREADY_DECIDED', message: '이미 처리된 신청입니다.' }];
        const approve = r[3] === 'approve';
        Object.assign(item, {
          status: approve ? 'APPROVED' : 'REJECTED',
          approvable: false,
          decidedAt: NOW.toISOString(),
          note: body.note || null,
          decidedBy: SESSION.user.name,
        });
        // 시간순이 아니라 "대기 먼저, 처리한 것은 최근 순"으로 준다
        requests.inbox.splice(requests.inbox.indexOf(item), 1);
        requests.inbox.splice(requests.inbox.filter((x) => x.status === 'PENDING').length, 0, item);
        if (approve) e.electorate += 1;
        return [
          200,
          { id: item.id, status: item.status, ...(approve ? { electorate: e.electorate } : {}) },
        ];
      }
      return notFound;
    }
    return null;
  }
  const log = [];
  // 초안 만들기로 들어온 본문
  const created = [];
  // 로그인한 사람의 권한과 단체, 권한 부여 목록, 감사 로그. 시나리오마다 바꿔 끼운다.
  const orgAdminGrant = {
    id: 'gr1',
    userId: SESSION.user.id,
    role: 'ORG_ADMIN',
    permission: null,
    resourceType: 'ORGANIZATION',
    resourceId: 'org1',
    expiresAt: null,
  };
  const systemAdminGrant = {
    id: 'gr0',
    userId: SESSION.user.id,
    role: 'SYSTEM_ADMIN',
    permission: null,
    resourceType: 'SYSTEM',
    resourceId: null,
    expiresAt: null,
  };
  const people = {
    u1: { name: SESSION.user.name, studentId: SESSION.user.studentId },
    u2: { name: '나목련', studentId: '20245002' },
    u3: { name: '도라지', studentId: '20245003' },
  };
  const access = {
    orgAdminGrant,
    systemAdminGrant,
    // GET /me 의 grants
    mine: [orgAdminGrant],
    // true 면 선거 목록이 빈다 (첫 화면의 빈 상태)
    noElections: false,
    orgs: [
      { id: 'org1', slug: 'house', name: '하우스연합회', verified: true },
      { id: 'org-photo', slug: 'org-3f9a1c20be', name: '지스트 사진 동아리', verified: false },
    ],
    // GET /grants 가 돌려주는 부여 (범위별)
    grants: [
      orgAdminGrant,
      {
        id: 'gr2',
        userId: 'u2',
        role: 'ROSTER_MANAGER',
        permission: null,
        resourceType: 'ORGANIZATION',
        resourceId: 'org1',
        expiresAt: iso(24 * 30),
      },
      {
        id: 'gr3',
        userId: 'u3',
        role: null,
        permission: 'audit.view',
        resourceType: 'ORGANIZATION',
        resourceId: 'org1',
        expiresAt: null,
      },
      systemAdminGrant,
    ],
    audit: [],
    chainOk: true,
    // 만들 수 있는 단체 수와 내가 낸 한도 요청 (GET /org-quota-requests/mine)
    quota: { quota: 10, used: 1, request: null },
    // 시스템 관리자가 보는 한도 요청 (GET /org-quota-requests)
    quotaInbox: [
      {
        id: 'qr1',
        reason: '학과 행사마다 단체를 따로 두려고 해요.\n올해 행사가 열두 개 잡혀 있어요.',
        requested: 20,
        status: 'PENDING',
        granted: null,
        note: null,
        createdAt: iso(-5),
        decidedAt: null,
        user: { id: 'u2', name: '나목련', studentId: '20245002', quota: 10, used: 10 },
      },
      {
        id: 'qr0',
        reason: '동아리 연합 행사',
        requested: 15,
        status: 'APPROVED',
        granted: 15,
        note: null,
        createdAt: iso(-72),
        decidedAt: iso(-70),
        user: { id: 'u3', name: '도라지', studentId: '20245003', quota: 15, used: 11 },
      },
    ],
  };
  const isSystemAdmin = () => access.mine.some((g) => g.role === 'SYSTEM_ADMIN');
  const record = (action, resourceType, resourceId, detail = null, actorId = SESSION.user.id) => {
    const seq = access.audit.length + 1;
    access.audit.push({
      seq: String(seq),
      at: iso(0, -(200 - seq) * 3),
      actorId,
      action,
      resourceType,
      resourceId,
      detail,
      prevHash: seq === 1 ? 'a1'.repeat(32) : access.audit[seq - 2].hash,
      hash: (seq * 2654435761).toString(16).padStart(8, '0').repeat(8),
    });
  };
  for (let i = 0; i < 44; i++) record('token.issue', 'ELECTION', 'e-g16', null, `voter${i}`);
  record('org.create', 'ORGANIZATION', 'org1', { slug: 'house', grantId: 'gr1' });
  record('grant.create', 'ORGANIZATION', 'org1', {
    grantId: 'gr2',
    userId: 'u2',
    role: 'ROSTER_MANAGER',
  });
  record('roster.version.create', 'GROUP', 'g1', { version: 3, memberCount: 1283 }, 'u2');
  record('election.create', 'ELECTION', 'e-g16', { orgId: 'org1' });
  record('election.freeze', 'ELECTION', 'e-g16', {
    electorate: 312,
    rosterHash: 'c0ffee'.repeat(10),
  });
  record('election.close.denied', 'ELECTION', 'e-g16', null, 'cku3r9x0b0001s8d2q7n5m4zz');
  record('token.issue', 'ELECTION', 'e-g16', null, 'cku3r9x0b0001s8d2q7n5m4zz');
  record('org.verify', 'ORGANIZATION', 'org1', { slug: 'house' }, 'cksysadmin000000000000000a');
  const initialAccess = JSON.stringify({
    orgs: access.orgs,
    grants: access.grants,
    quota: access.quota,
    quotaInbox: access.quotaInbox,
  });
  const auditLength = access.audit.length;
  /** 시나리오가 바꾼 권한·단체·기록을 처음으로 돌린다 */
  access.reset = () => {
    Object.assign(access, JSON.parse(initialAccess));
    access.mine = [orgAdminGrant];
    access.noElections = false;
    access.chainOk = true;
    access.audit.length = auditLength;
  };

  const roster = rosterBackend({ group, iso, record });
  const house = houseBackend({ group, versions, now: NOW });

  function api(method, path, headers, body, query) {
    const auth = headers.authorization === `Bearer ${SESSION.token}`;
    const m = (re) => path.match(re);
    let r;
    if (path === '/auth/dev-login' && method === 'POST') return [200, SESSION];
    if ((r = m(/^\/elections\/([^/]+)\/turnout$/))) {
      const e = elections.get(r[1]);
      if (!e || e.turnoutVisibility === 'NONE') return notFound;
      if (e.turnoutVisibility === 'ELECTORATE' && !(auth && e.eligible))
        return [403, { code: 'FORBIDDEN', message: '이 선거의 투표권자만 볼 수 있어요.' }];
      return [200, turnout(e)];
    }
    if (!auth) return [401, { code: 'UNAUTHENTICATED', message: '로그인이 필요해요.' }];
    if (path === '/me') return [200, { user: SESSION.user, grants: access.mine }];
    if (path === '/orgs' && method === 'GET') return [200, access.orgs];
    if (path === '/orgs' && method === 'POST') {
      // gpyo-api 와 같은 규칙: 앞뒤 공백을 뺀 2~40자, 만든 사람이 관리자(시스템 관리자는 제외)
      const name = String(body.name ?? '')
        .trim()
        .replace(/\s+/g, ' ');
      if ([...name].length < 2 || [...name].length > 40)
        return [
          400,
          { code: 'ORG_NAME_INVALID', message: '단체 이름은 2자 이상 40자 이하로 적어 주세요.' },
        ];
      if (!isSystemAdmin() && access.quota.used >= access.quota.quota)
        return [
          403,
          {
            code: 'ORG_LIMIT',
            message: `단체는 ${access.quota.quota}개까지 만들 수 있어요. 더 필요하면 한도를 늘려 달라고 요청해 주세요.`,
          },
        ];
      access.quota.used += 1;
      const org = {
        id: `org${access.orgs.length + 1}`,
        slug: 'org-7c41d09e2a',
        name,
        verified: false,
      };
      access.orgs.push(org);
      if (!isSystemAdmin()) {
        const grant = { ...orgAdminGrant, id: `gr-${org.id}`, resourceId: org.id };
        access.mine = [...access.mine, grant];
        access.grants.push(grant);
      }
      record('org.create', 'ORGANIZATION', org.id, { slug: org.slug });
      return [201, org];
    }
    if ((r = m(/^\/orgs\/([^/]+)\/verify$/)) && (method === 'POST' || method === 'DELETE')) {
      if (!isSystemAdmin())
        return [403, { code: 'FORBIDDEN', message: '이 작업을 할 권한이 없습니다.' }];
      const org = access.orgs.find((o) => o.id === r[1]);
      if (!org) return notFound;
      org.verified = method === 'POST';
      record(org.verified ? 'org.verify' : 'org.unverify', 'ORGANIZATION', org.id, {
        slug: org.slug,
      });
      return [200, org];
    }
    if ((r = m(/^\/orgs\/([^/]+)$/)) && method === 'PATCH') {
      const org = access.orgs.find((o) => o.id === r[1]);
      if (!org) return notFound;
      if (!isSystemAdmin() && !access.mine.some((g) => g.resourceId === org.id))
        return [403, { code: 'FORBIDDEN', message: '이 작업을 할 권한이 없습니다.' }];
      const from = org.name;
      org.name = String(body.name).trim();
      // 확인된 단체가 이름을 바꾸면 표시가 떨어진다 (시스템 관리자가 바꿀 때는 그대로)
      const unverified = org.verified && !isSystemAdmin();
      if (unverified) org.verified = false;
      record('org.rename', 'ORGANIZATION', org.id, { from, to: org.name, unverified });
      return [200, org];
    }
    if (path === '/org-quota-requests/mine' && method === 'GET')
      return [200, { ...access.quota, unlimited: isSystemAdmin(), max: 100 }];
    if (path === '/org-quota-requests' && method === 'POST') {
      if (access.quota.request?.status === 'PENDING')
        return [
          409,
          { code: 'QUOTA_REQUEST_PENDING', message: '이미 낸 요청이 처리되기를 기다리고 있어요.' },
        ];
      access.quota.request = {
        id: 'qr-mine',
        reason: String(body.reason),
        requested: body.requested,
        status: 'PENDING',
        granted: null,
        note: null,
        createdAt: new Date(NOW).toISOString(),
        decidedAt: null,
      };
      record('org.quota.request', 'SYSTEM', null, {
        requestId: 'qr-mine',
        requested: body.requested,
        quota: access.quota.quota,
      });
      return [201, access.quota.request];
    }
    if (path === '/org-quota-requests' && method === 'GET') {
      if (!isSystemAdmin())
        return [403, { code: 'FORBIDDEN', message: '이 작업을 할 권한이 없습니다.' }];
      return [200, access.quotaInbox];
    }
    if ((r = m(/^\/org-quota-requests\/([^/]+)\/(approve|reject)$/)) && method === 'POST') {
      if (!isSystemAdmin())
        return [403, { code: 'FORBIDDEN', message: '이 작업을 할 권한이 없습니다.' }];
      const item = access.quotaInbox.find((x) => x.id === r[1]);
      if (!item) return notFound;
      if (item.status !== 'PENDING')
        return [409, { code: 'QUOTA_REQUEST_DECIDED', message: '이미 처리한 요청이에요.' }];
      const approve = r[2] === 'approve';
      Object.assign(item, {
        status: approve ? 'APPROVED' : 'REJECTED',
        granted: approve ? (body.granted ?? item.requested) : null,
        note: body.note ?? null,
        decidedAt: new Date(NOW).toISOString(),
      });
      if (approve) item.user.quota = item.granted;
      // 감사 로그에는 사유와 메모를 적지 않는다
      record(approve ? 'org.quota.approve' : 'org.quota.reject', 'SYSTEM', null, {
        requestId: item.id,
        userId: item.user.id,
        requested: item.requested,
        ...(approve ? { granted: item.granted } : {}),
      });
      const { user: _user, ...rest } = item;
      return [200, rest];
    }
    if (m(/^\/orgs\/[^/]+\/groups$/) && path !== '/orgs/org1/groups' && method === 'GET')
      return [200, []];
    if (path === '/users' && method === 'GET') {
      const found = Object.entries(people).filter(
        ([, p]) => p.studentId === query.get('studentId'),
      );
      return [
        200,
        found.map(([id, p]) => ({
          id,
          name: p.name,
          email: `${id}@gm.gist.ac.kr`,
          studentId: p.studentId,
        })),
      ];
    }
    if (path === '/grants' && method === 'GET') {
      const type = query.get('resourceType');
      const id = query.get('resourceId');
      const may =
        type === 'SYSTEM'
          ? isSystemAdmin()
          : isSystemAdmin() || access.mine.some((g) => g.resourceId === id);
      if (!may) return [403, { code: 'FORBIDDEN', message: '이 작업을 할 권한이 없습니다.' }];
      return [
        200,
        access.grants
          .filter((g) => g.resourceType === type && g.resourceId === id)
          .map((g) => ({ ...g, user: people[g.userId] })),
      ];
    }
    if (path === '/grants' && method === 'POST') {
      // 조직 관리자는 시스템 범위의 역할을 줄 수 없고, 자신보다 큰 권한도 줄 수 없다
      if (body.userId === 'u3' && body.role === 'ORG_ADMIN')
        return [
          403,
          { code: 'GRANT_EXCEEDS_OWN', message: '자신이 가진 것보다 큰 권한은 줄 수 없습니다.' },
        ];
      const grant = {
        id: `gr${access.grants.length + 10}`,
        userId: body.userId,
        role: body.role ?? null,
        permission: body.permission ?? null,
        resourceType: body.resourceType,
        resourceId: body.resourceId ?? null,
        expiresAt: body.expiresAt ?? null,
      };
      access.grants.push(grant);
      if (grant.userId === SESSION.user.id) access.mine = [...access.mine, grant];
      record('grant.create', grant.resourceType, grant.resourceId, {
        grantId: grant.id,
        userId: grant.userId,
        role: grant.role,
      });
      return [201, grant];
    }
    if ((r = m(/^\/grants\/([^/]+)$/)) && method === 'DELETE') {
      const i = access.grants.findIndex((g) => g.id === r[1]);
      if (i < 0) return notFound;
      const [gone] = access.grants.splice(i, 1);
      access.mine = access.mine.filter((g) => g.id !== gone.id);
      record('grant.revoke', gone.resourceType, gone.resourceId, {
        grantId: gone.id,
        userId: gone.userId,
      });
      return [204, null];
    }
    if (path === '/audit/verify' && method === 'GET') {
      if (!isSystemAdmin())
        return [403, { code: 'FORBIDDEN', message: '이 작업을 할 권한이 없습니다.' }];
      return [
        200,
        {
          ok: access.chainOk,
          count: access.audit.length,
          headHash: access.audit[access.audit.length - 1].hash,
          brokenAtSeq: access.chainOk ? null : '17',
        },
      ];
    }
    if (path === '/audit' && method === 'GET') {
      // 전체 기록은 시스템 범위의 권한이 있어야 하고, 선거별 기록은 그 선거의 관리자가 본다
      const electionId = query.get('electionId');
      if (!electionId && !isSystemAdmin())
        return [403, { code: 'FORBIDDEN', message: '이 작업을 할 권한이 없습니다.' }];
      const limit = Number(query.get('limit')) || 100;
      const before = query.get('before');
      let rows = access.audit.filter((x) => !electionId || x.resourceId === electionId);
      if (query.get('order') === 'desc') rows = rows.slice().reverse();
      if (before) rows = rows.filter((x) => Number(x.seq) < Number(before));
      const items = rows.slice(0, limit);
      return [200, { items, next: items.length === limit ? items[items.length - 1].seq : null }];
    }
    if (path === '/elections' && method === 'GET')
      return [200, access.noElections ? [] : [...elections.values()].map(summary)];
    if ((r = roster.api(method, path, body, query))) return r;
    if ((r = house.api(method, path, body, query))) return r;
    if (path === '/orgs/org1/elections' && method === 'POST') {
      created.push(body);
      return [201, { id: 'e-i16', status: 'DRAFT' }];
    }
    if (path === '/groups/g1/versions' && method === 'GET') return [200, versions];
    if (path === '/groups/g1/versions' && method === 'POST') {
      const result = upload();
      // 미리 보기는 저장하지 않으므로 버전이 없다
      if (query.get('dryRun') === 'true')
        return [201, { ...result, version: null, versionId: null }];
      {
        group.latestVersion = result.version;
        versions.unshift({
          id: result.versionId,
          version: result.version,
          source: 'UPLOAD',
          fileName: '거주자명단_0112.csv',
          memberCount: result.memberCount,
          contentHash: result.contentHash,
          summary: result.summary,
          createdAt: NOW.toISOString(),
        });
      }
      return [201, result];
    }
    if (m(/^\/groups\/g1\/versions\/\d+\/members/)) {
      // 검색어는 서버가 받아 명단 전체에서 찾는다
      const q = query?.get('q') ?? '';
      const found = q
        ? members.filter((p) => p.studentId.includes(q) || p.name.includes(q))
        : members;
      return [200, { items: found, total: q ? found.length : 1283, page: 1, pageSize: 100 }];
    }
    if ((r = requestsApi(method, path, body))) return r;
    if ((r = vaultApi(method, path, body, query))) return r;
    if ((r = m(/^\/elections\/([^/]+)\/trustees\/me\/key$/)) && method === 'POST') {
      const e = elections.get(r[1]);
      if (!e || e.trusteeIndex === null) return notFound;
      // gpyo-api 와 같은 검증: 이 선거와 위원 번호에 묶인 비밀키 지식 증명
      const ok = C.scheme(C.ristretto).verifyKey(
        C.trusteeCtx(e.id, e.trusteeIndex),
        C.ristretto.dec(unhex(body.h)),
        { c: BigInt('0x' + body.pok.c), z: BigInt('0x' + body.pok.z) },
      );
      if (!ok)
        return [400, { code: 'INVALID_KEY_PROOF', message: '공개키의 증명이 맞지 않습니다.' }];
      e.keys.add(e.trusteeIndex);
      // 낸 공개키를 선거 정의에 넣고, 다른 키로 맡겨 둔 보관분은 지운다(gpyo-api 와 같다)
      e.election.trustees[e.trusteeIndex] = { h: body.h, pok: body.pok };
      vault.rows = vault.rows.filter((x) => x.electionId !== e.id || x.h === body.h);
      return [200, { index: e.trusteeIndex, keySubmitted: true }];
    }
    if ((r = m(/^\/elections\/([^/]+)\/tally\/tie-break$/)) && method === 'POST') {
      const e = elections.get(r[1]);
      if (!e || e.status !== 'TALLIED') return notFound;
      e.tieOrder = body.order;
      return [200, { id: e.id, status: e.status, contest: outcomeContests(e)[body.contest] }];
    }
    if ((r = m(/^\/elections\/([^/]+)(\/[a-z]+)?$/))) {
      const e = elections.get(r[1]);
      if (!e) return notFound;
      const sub = r[2] ?? '';
      if (sub === '/tally' && method === 'GET') {
        if (!e.board.tally || (e.status !== 'TALLIED' && e.status !== 'PUBLISHED')) return notFound;
        return [
          200,
          {
            counts: e.board.tally.counts,
            outcome: { contests: outcomeContests(e) },
            electorate: e.electorate,
            issued: e.issued.size,
            ballots: e.board.entries.length,
            boardHeadHash: e.board.entries[e.board.entries.length - 1].chainHash,
            publishedAt: null,
          },
        ];
      }
      if (sub === '' && method === 'GET')
        return [
          200,
          {
            id: e.id,
            title: e.title,
            org: orgOf(e),
            // 확정 전에는 발급 키와 위원 키가 정해지지 않아 선거 정의가 없다
            election: e.status === 'DRAFT' ? null : e.election,
            contests: e.election.contests.map((c, k) => ({
              title: c.title,
              type: e.types?.[k] ?? 'SINGLE',
              ...(c.type === 'ranked' ? { ranked: rankedSettings(c) } : {}),
              options: c.options.map((label, i) => ({
                label,
                number: label === '기권' ? null : i + 1,
                materials: materialsOf(e, i),
              })),
            })),
            status: e.status,
            opensAt: e.opensAt,
            closesAt: e.closesAt,
            boxUrl: BOX_ORIGIN,
            rules,
            turnoutVisibility: e.turnoutVisibility,
            turnoutRefreshMin: 10,
            me: {
              eligible: e.eligible,
              tokenIssuedAt: summary(e).tokenIssuedAt,
              trustee:
                e.trusteeIndex === null
                  ? null
                  : { index: e.trusteeIndex, keySubmitted: e.keys.has(e.trusteeIndex) },
              permissions: ['election.manage', 'turnout.view_aggregate', 'tally.run'],
            },
          },
        ];
      if (sub === '/token' && method === 'POST') {
        if (e.issued.has(SESSION.token))
          return [409, { code: 'TOKEN_ALREADY_ISSUED', message: '이미 투표권을 받았어요.' }];
        e.issued.add(SESSION.token);
        return [200, { blindSig: hex(C.token.blindSign(e.issuer, unhex(body.blinded))) }];
      }
      if (sub === '/result') {
        if (!e.board.tally || e.status !== 'PUBLISHED') return notFound;
        const counts = e.board.tally.counts;
        const ballots = e.board.entries.length;
        const pct = Math.round((ballots / e.electorate) * 1000) / 10;
        return [
          200,
          {
            counts,
            outcome: {
              turnoutPct: pct,
              quorum: { quorumPct: 33, quorumMet: pct >= 33 },
              contests: outcomeContests(e),
            },
            electorate: e.electorate,
            issued: e.issued.size,
            ballots,
            boardHeadHash: e.board.entries[ballots - 1].chainHash,
            publishedAt: iso(-970),
          },
        ];
      }
      if (sub === '/admin') {
        const draft = e.status === 'DRAFT';
        const ballots = draft ? null : e.votedBase ? voted(e) - 1 : e.board.entries.length;
        return [
          200,
          {
            id: e.id,
            orgId: 'org1',
            title: e.title,
            status: e.status,
            opensAt: e.opensAt,
            closesAt: e.closesAt,
            contests: e.election.contests.map((c, k) => ({
              title: c.title,
              type: e.types?.[k] ?? 'SINGLE',
              ...(c.type === 'ranked' ? { ranked: rankedSettings(c) } : {}),
              winRule: null,
              options: c.options.map((label, i) => ({
                label,
                number: label === '기권' ? null : i + 1,
                detail: materialsOf(e, i).length ? { materials: materialsOf(e, i) } : null,
              })),
            })),
            rules,
            groupVersionId: 'gv3',
            categoryFilter: null,
            turnoutVisibility: e.turnoutVisibility,
            turnoutRefreshMin: 10,
            ballotType: 'SECRET',
            frozenAt: draft ? null : e.opensAt,
            rosterHash: draft ? null : 'ab'.repeat(32),
            electorate: draft ? null : e.electorate,
            issued: draft ? null : voted(e),
            boxBallots: ballots,
            ballots,
            boxStatus: draft ? null : e.status === 'FROZEN' ? 'OPEN' : e.status,
            trustees: trusteeNames.map((name, index) => ({
              index,
              userId: trusteeUser(e, index),
              name,
              keySubmitted: e.keys.has(index),
              decryptionSubmitted: e.decrypted.has(index),
            })),
          },
        ];
      }
    }
    return notFound;
  }
  function box(method, path, headers, body, query) {
    const r = path.match(
      /^\/elections\/([^/]+)(?:\/(ballots|board|receipts|decryptions)(?:\/([0-9a-f]+))?)?$/,
    );
    const e = r && elections.get(r[1]);
    // 투표함은 확정할 때 등록된다. 초안은 모른다.
    if (!e || e.status === 'DRAFT') return notFound;
    const decryptions = () => ({
      submitted: [...e.decrypted].sort((a, b) => a - b),
      required: e.election.trustees.length,
    });
    if (!r[2] && method === 'GET') {
      const last = e.board.entries[e.board.entries.length - 1];
      return [
        200,
        {
          election: e.election,
          status: e.status === 'FROZEN' ? 'OPEN' : e.status === 'PUBLISHED' ? 'TALLIED' : e.status,
          opensAt: e.opensAt,
          closesAt: e.closesAt,
          head: {
            count: e.board.entries.length,
            chainHash: last ? last.chainHash : C.genesis(e.id),
          },
          decryptions: decryptions(),
        },
      ];
    }
    if (r[2] === 'ballots' && method === 'POST') return accept(e, body);
    if (r[2] === 'board') {
      // gpyo-box 와 같게: from 을 주면 그 기록부터 한 쪽만, 안 주면 전체
      if (!query.has('from')) return [200, e.board];
      const from = Number(query.get('from'));
      const entries = e.board.entries.slice(from, from + (e.pageSize ?? 1000));
      const next = from + entries.length < e.board.entries.length ? from + entries.length : null;
      return [
        200,
        {
          ...e.board,
          entries,
          page: { from, next, count: e.board.entries.length, chainHash: '' },
        },
      ];
    }
    if (r[2] === 'receipts') {
      const index = e.board.entries.findIndex((x) => x.receipt === r[3]);
      return [200, index < 0 ? { found: false } : { found: true, index }];
    }
    if (r[2] === 'decryptions' && method === 'POST') {
      if (e.decrypted.has(body.trustee))
        return [409, { code: 'ALREADY_SUBMITTED', message: '이미 제출했습니다.' }];
      // 낸 몫이 진짜인지 본다: 나머지 위원의 몫을 채워 합계를 조립해 보면 증명이 틀린 몫은 걸린다
      try {
        C.assembleTally(
          e.board,
          e.trustees.map((t, i) =>
            i === body.trustee ? body.shares : C.trusteeDecrypt(e.board, i, t.x),
          ),
        );
      } catch (err) {
        return [400, { code: 'BAD_PROOF', message: String(err.message ?? err) }];
      }
      e.decrypted.add(body.trustee);
      const d = decryptions();
      return [201, { status: e.status, ...d }];
    }
    return notFound;
  }

  /** 브라우저 컨텍스트에 붙인다. 지나간 요청은 log 에 남긴다. */
  async function attach(context) {
    const cors = {
      'access-control-allow-origin': WEB,
      'access-control-allow-headers': 'authorization, content-type, accept',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };
    await context.route(`${MATERIALS}/**`, async (route) => {
      const req = route.request();
      log.push({
        to: 'materials',
        method: req.method(),
        path: new URL(req.url()).pathname,
        query: '',
        headers: await req.allHeaders(),
      });
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: '<!doctype html><title>자료</title><p>바깥 사이트의 자료</p>',
      });
    });
    for (const [base, handler, name] of [
      [API, api, 'api'],
      [BOX, box, 'box'],
    ]) {
      await context.route(`${base}/**`, async (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const headers = await req.allHeaders();
        const url = new URL(req.url());
        let body;
        try {
          body = req.postDataJSON();
        } catch {
          body = undefined;
        }
        log.push({
          to: name,
          method: req.method(),
          path: url.pathname,
          query: url.searchParams.toString(),
          headers,
          body,
        });
        let status, payload;
        try {
          [status, payload] = handler(
            req.method(),
            url.pathname.replace(/^\/v1/, ''),
            headers,
            body ?? {},
            url.searchParams,
          );
        } catch (err) {
          [status, payload] = [400, { code: 'BAD_REQUEST', message: String(err.message ?? err) }];
        }
        return route.fulfill({
          status,
          headers: { ...cors, 'content-type': 'application/json' },
          body: status === 204 ? undefined : JSON.stringify(payload),
        });
      });
    }
  }
  return {
    attach,
    log,
    created,
    access,
    elections,
    requests,
    c15Receipts,
    trusteeKey: (e, i) => ({
      format: 'gpyo-trustee-key/v1',
      electionId: e.id,
      index: i,
      x: e.trustees[i].x,
      h: e.trustees[i].pub.h,
    }),
    closed,
    g,
    roster,
    house,
    sc40,
    cl7,
    vault,
    make,
    /** 개표 위원 화면의 점검을 처음 상태로 되돌린다 */
    resetTrustee() {
      Object.assign(vault, { passkey: null, phrase: null, rows: [], puts: [], bodies: [] });
      elections.get('e-i16').keys = new Set([0]);
      elections.delete('e-j16');
      closed.decrypted = new Set([0]);
    },
  };
}

(async () => {
  // 하우스 사이트와 그 API 는 앱과 다른 출처의 서버로 띄운다 (포트는 앱의 포트 바로 뒤 네 개)
  const house = await houseServers({ port: PORT + 1, web: WEB });
  if (!noBuild) {
    const build = spawnSync('bun', ['run', 'build'], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        VITE_API_BASE_URL: API,
        VITE_BOX_BASE_URL: BOX,
        VITE_IDP_AUTHORIZE_URL: 'https://idp.gpyo.test/authorize',
        VITE_IDP_TOKEN_URL: 'https://idp.gpyo.test/token',
        VITE_IDP_CLIENT_ID: 'gpyo-web',
        VITE_IDP_REDIRECT_URI: `${WEB}/login/callback`,
        VITE_AUTH_MODE: '',
        ...house.env,
      },
    });
    if (build.status !== 0) process.exit(build.status ?? 1);
  }
  mkdirSync(out, { recursive: true });
  const server = await serve();
  const backends = await fakeBackends();
  const browser = await chromium.launch();
  const problems = [];
  const shots = [];

  async function open({ width, height, signedIn = true, serviceWorkers = 'block', mocked = true }) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 2,
      locale: 'ko-KR',
      timezoneId: 'Asia/Seoul',
      serviceWorkers,
      acceptDownloads: true,
    });
    if (mocked) await backends.attach(context);
    if (signedIn)
      await context.addInitScript(
        (s) => sessionStorage.setItem('gpyo.session', JSON.stringify(s)),
        SESSION,
      );
    // 화면에 찍히는 날짜가 늘 같도록 Date 만 고정한다. page.clock 으로 고정하면 performance.now() 까지 바뀌어서,
    // 페이지를 새로 연 뒤의 화면 전환(프레임 시각으로 도는 움직임)이 한참 뒤에야 시작되고 그 사이 빈 화면이 찍힌다.
    await context.addInitScript((now) => {
      const Real = Date;
      class Fixed extends Real {
        constructor(...args) {
          if (args.length) super(...args);
          else super(now);
        }
        static now() {
          return now;
        }
      }
      globalThis.Date = Fixed;
    }, NOW.getTime());
    const page = await context.newPage();
    page.on('console', (msg) => {
      // 흉내 낸 백엔드가 일부러 돌려준 401·403·404·409 는 브라우저가 콘솔에 남긴다. 그건 문제가 아니다.
      if (
        msg.type() === 'error' &&
        !/Failed to load resource: the server responded with a status of 40[1349]/.test(msg.text())
      )
        problems.push(`[console] ${page.url()} ${msg.text()}`);
    });
    page.on('pageerror', (err) => problems.push(`[pageerror] ${page.url()} ${err.message}`));
    return { context, page };
  }
  async function shot(page, name, { full = true } = {}) {
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    // 화면 전환(서서히 나타나기)이 끝난 모습을 찍는다. 시계를 멈춰 둔 탓에 전환이 끝나지 않고
    // 투명한 채로 남는 일이 있어서, 돌고 있는 전환은 끝으로 보낸다.
    await page.evaluate(() => {
      for (const a of document.getAnimations())
        if (a.effect?.getTiming().iterations !== Infinity) a.finish();
    });
    // 화면이 바뀔 때의 떠오르는 움직임(__root 의 motion.div)이 끝난 뒤에 찍는다. 끝나기 전에 찍으면 빈 화면이 찍힌다.
    await page
      .waitForFunction(() => !document.querySelector('div[style*="opacity: 0"]'), null, {
        timeout: 5000,
      })
      .catch(() => problems.push(`[transition] ${name}: 화면 전환이 끝나지 않았어요`));
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
      spinners: document.querySelectorAll('[aria-label="불러오는 중"]').length,
    }));
    if (m.sw > m.iw) problems.push(`[overflow] ${name}: 내용 폭 ${m.sw}px > 화면 폭 ${m.iw}px`);
    if (m.spinners) problems.push(`[loading] ${name}: 아직 불러오는 중인 채로 찍혔어요`);
    await page.screenshot({ path: join(out, `${name}.png`), fullPage: full });
    shots.push(name);
  }
  /** 서비스 워커가 설치를 마치고 이 페이지를 맡을 때까지 기다린다 */
  const swReady = (page) =>
    page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      if (reg.active.state !== 'activated')
        await new Promise((ok) =>
          reg.active.addEventListener(
            'statechange',
            () => reg.active.state === 'activated' && ok(),
          ),
        );
      if (!navigator.serviceWorker.controller)
        await new Promise((ok) =>
          navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }),
        );
    });
  const go = (page, path) => page.goto(`${WEB}${path}`);
  /** 참고 자료 링크: 정해진 수만큼 있고, 모두 https 이며 새 탭에서 열리고, 앱이 바깥 자원을 끼워 넣지 않았다 */
  async function checkMaterialLinks(page, name, count) {
    const found = await page.evaluate(() => ({
      links: [...document.querySelectorAll('a[target="_blank"]')].map((a) => ({
        href: a.getAttribute('href'),
        rel: a.getAttribute('rel'),
      })),
      embedded: document.querySelectorAll('iframe, embed, object, img[src^="http"]').length,
    }));
    if (found.links.length !== count)
      problems.push(`[materials] ${name}: 자료 링크 ${found.links.length}개 (예상 ${count}개)`);
    for (const a of found.links)
      if (!a.href.startsWith(`${MATERIALS}/`) || a.rel !== 'noreferrer noopener')
        problems.push(`[materials] ${name}: 링크가 예상과 달라요 ${JSON.stringify(a)}`);
    if (found.embedded) problems.push(`[materials] ${name}: 바깥 자원을 끼워 넣었어요`);
  }

  // ── 투표자 (390×844) ──
  {
    const { context, page } = await open({ width: 390, height: 844, signedIn: false });
    await go(page, '/');
    await shot(page, 'voter-01-main');
    await go(page, '/elections/e-g16/turnout');
    await page.getByText('로그인이 필요해요').waitFor();
    await shot(page, 'voter-12-turnout-login');
    await go(page, '/elections/e-rule/turnout');
    await page.getByText('만들지 않은 페이지예요').waitFor();
    await shot(page, 'voter-13-turnout-none');
    await go(page, '/elections/e-small/turnout');
    // 투표율 응답에는 선거 이름이 없다. 로그인하지 않으면 이름 없이 보여 준다.
    await page.getByRole('heading', { name: '투표율' }).waitFor();
    await page.getByText('37.5%').first().waitFor();
    await shot(page, 'voter-14-turnout-public-small');
    if (await page.getByText('선거인 24명').count())
      problems.push('[turnout] 소규모 선거인데 인원수가 보여요');
    await go(page, '/dev-login');
    await page.getByText('페이지를 찾을 수 없어요').waitFor();
    await context.close();
  }
  {
    const { context, page } = await open({ width: 390, height: 844 });
    await go(page, '/');
    await page.getByText('제16대 G하우스장 선거').first().waitFor();
    await shot(page, 'voter-02-home');
    await page.getByRole('link', { name: '투표하러 가기' }).first().click();
    await page.getByRole('button', { name: '투표하기' }).waitFor();
    await checkMaterialLinks(page, 'voter-03-detail', 4);
    await shot(page, 'voter-03-detail');
    await page.getByRole('button', { name: '투표하기' }).click();
    await page.getByRole('radiogroup').waitFor();
    await page.getByRole('radio').first().check({ force: true });
    await checkMaterialLinks(page, 'voter-04-ballot', 4);
    await shot(page, 'voter-04-ballot');
    // 자료는 새 탭에서 열리고, 고르던 선택지는 그대로 남는다
    const before = backends.log.length;
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('link', { name: /박바다 정책자료집/ }).click(),
    ]);
    await popup.waitForLoadState();
    if (popup.url() !== `${MATERIALS}/bada/policy.pdf`)
      problems.push(`[materials] 새 탭의 주소: ${popup.url()}`);
    if ((await popup.evaluate(() => window.opener)) !== null)
      problems.push('[materials] 새 탭이 이 화면(opener)을 건드릴 수 있어요');
    if ((await popup.evaluate(() => document.referrer)) !== '')
      problems.push('[materials] 새 탭에 어디서 왔는지(referrer)가 전해졌어요');
    await popup.close();
    const opened = backends.log.slice(before).filter((c) => c.to === 'materials');
    if (opened.length !== 1 || 'referer' in opened[0].headers || 'cookie' in opened[0].headers)
      problems.push(`[materials] 자료 요청이 예상과 달라요: ${JSON.stringify(opened)}`);
    if (!page.url().endsWith('/elections/e-g16/vote'))
      problems.push(`[materials] 자료를 열었더니 투표 화면을 벗어났어요: ${page.url()}`);
    const checked = await page.getByRole('radio').evaluateAll((els) => els.map((el) => el.checked));
    if (checked.join() !== 'true,false,false')
      problems.push(`[materials] 자료를 열었더니 고른 선택지가 바뀌었어요: ${checked.join()}`);
    await page.getByRole('button', { name: '다음' }).click();
    await page.getByText('이대로 제출할까요?').waitFor();
    await shot(page, 'voter-05-confirm');
    await page.getByRole('button', { name: '표 열어 보기' }).click();
    await page.getByText('고른 그대로 암호화돼 있었어요').waitFor();
    await page.getByText('열어 본 내용').click();
    await shot(page, 'voter-06-confirm-opened');
    await page.getByRole('button', { name: '제출하기' }).click();
    await page.getByText('투표가 완료됐어요').waitFor();
    await page.getByText('투표함 등록 완료').waitFor();
    await shot(page, 'voter-07-done');
    const stored = await page.evaluate(() =>
      Object.keys(localStorage)
        .sort()
        .map((k) => [
          k,
          Object.keys(JSON.parse(localStorage.getItem(k)))
            .sort()
            .join(','),
        ]),
    );
    const expected = JSON.stringify([
      ['gpyo.receipt.e-g16', 'chainHash,receipt,revision'],
      ['gpyo.token.e-g16', 'signature,token'],
    ]);
    if (JSON.stringify(stored) !== expected)
      problems.push(`[storage] localStorage 에 예상 밖의 값: ${JSON.stringify(stored)}`);
    if (backends.g.board.entries.length !== 1)
      problems.push('[vote] 투표함에 표가 한 장 들어가야 해요');

    await go(page, '/');
    await page.getByText('투표 완료').waitFor();
    await shot(page, 'voter-02b-home-after-vote');
    await go(page, '/elections/e-g16/turnout');
    await page.getByText('제16대 G하우스장 선거').waitFor();
    await shot(page, 'voter-11-turnout');

    await go(page, '/elections/e-c15/result');
    await page.getByText('결과가 공표됐어요').waitFor();
    await shot(page, 'voter-09-result');
    await page.getByRole('button', { name: '결과 직접 검증하기' }).click();
    await page.getByText('다시 집계한 결과가 발표와 같아요').waitFor({ timeout: 120000 });
    await shot(page, 'voter-09b-result-verified');

    await go(page, '/verify?election=e-c15');
    await page.getByLabel('검증 코드').fill(backends.c15Receipts[3]);
    await page.getByRole('button', { name: '확인하기' }).click();
    await page.getByText('공개 투표함에 이 코드의 표가 들어 있어요').waitFor();
    await page.getByRole('button', { name: '결과 직접 검증하기' }).click();
    await page.getByText('다시 집계한 결과가 발표와 같아요').waitFor({ timeout: 120000 });
    await shot(page, 'voter-08-verify');

    // 게시판이 조작되면 브라우저 검증이 잡아낸다
    const c15 = backends.elections.get('e-c15');
    const honest = c15.board.tally.counts;
    c15.board.tally = { ...c15.board.tally, counts: [[40, 25, 3]] };
    await page.getByRole('button', { name: '다시 검증하기' }).click();
    await page.getByText('검증을 통과하지 못했어요').waitFor({ timeout: 120000 });
    await shot(page, 'voter-08b-verify-tampered');
    c15.board.tally = { ...c15.board.tally, counts: honest };

    backends.elections.get('e-rule').eligible = false;
    await go(page, '/elections/e-rule/not-eligible');
    await page.getByText('하우스연합회 운영세칙 개정 투표').waitFor();
    await shot(page, 'voter-10-not-eligible');
    // 이의신청: 보내기 → 접수됨 → 반려(다시 보낼 수 있음) → 승인(투표하러 가기)
    {
      const send = page.getByRole('button', { name: '이의신청 보내기' });
      if (!(await send.isDisabled())) problems.push('[request] 내용 없이 보낼 수 있다');
      await page.getByRole('button', { name: '소속이 달라요' }).click();
      await page
        .getByLabel('자세한 내용')
        .fill('1월 5일에 G하우스로 입사했어요.\n명부에는 아직 없는 것 같아요.');
      await send.click();
      await page.getByRole('heading', { name: /접수됐어요/ }).waitFor();
      await shot(page, 'voter-10b-request-pending');
      const sent = backends.requests.mine.get('e-rule');
      if (sent?.kind !== 'WRONG_CATEGORY' || !sent.reason.startsWith('1월 5일'))
        problems.push(`[request] 보낸 내용이 다르다: ${JSON.stringify(sent)}`);
      Object.assign(sent, {
        status: 'REJECTED',
        decidedAt: NOW.toISOString(),
        note: '하우스연합회 회원 명단에 없어요. 소속 하우스의 입사 확인서를 사무실에 내 주세요.',
      });
      await go(page, '/elections/e-rule/not-eligible');
      await page.getByRole('heading', { name: /반려됐어요/ }).waitFor();
      await page.getByRole('button', { name: '다시 보내기' }).waitFor();
      await shot(page, 'voter-10c-request-rejected');
      Object.assign(sent, { status: 'APPROVED', note: '입사 확인했어요.' });
      backends.elections.get('e-rule').eligible = true;
      await go(page, '/elections/e-rule/not-eligible');
      await page.getByRole('heading', { name: /승인됐어요/ }).waitFor();
      await shot(page, 'voter-10d-request-approved');
      await page.getByRole('link', { name: '투표하러 가기' }).click();
      await page.getByRole('button', { name: '투표하기' }).waitFor();
      backends.requests.mine.delete('e-rule');
    }
    backends.elections.get('e-rule').eligible = true;

    // 찬반 선거: 선택지에 붙은 자료, 긴 제목
    await go(page, '/elections/e-rule');
    await page.getByRole('button', { name: '투표하기' }).waitFor();
    await checkMaterialLinks(page, 'voter-03c-detail-yes-no', 2);
    await shot(page, 'voter-03c-detail-yes-no');
    await page.getByRole('button', { name: '투표하기' }).click();
    await page.getByRole('radiogroup').waitFor();
    await checkMaterialLinks(page, 'voter-04c-ballot-yes-no', 2);
    await shot(page, 'voter-04c-ballot-yes-no');
    await page.evaluate(() => localStorage.removeItem('gpyo.token.e-rule'));
    backends.elections.get('e-rule').issued.delete(SESSION.token);

    // 개표 위원: 홈에 위원으로 맡은 선거가 보인다. 화면 자체는 아래 "개표 위원" 블록에서 본다
    await go(page, '/');
    await page.getByRole('heading', { name: '개표 위원' }).waitFor();
    await shot(page, 'trustee-00-home');
    await context.close();
  }

  // ── 개표 위원: 키 보관소 (패스키 + 복구 문구) ──
  // Chromium 의 가상 인증기(CDP WebAuthn)로 진짜 WebAuthn 을 돈다. hasPrf 를 끄면 PRF 없는 기기가 된다.
  async function virtualAuthenticator(context, page, hasPrf) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        ctap2Version: 'ctap2_1',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
        hasPrf,
      },
    });
    return {
      credentials: async () =>
        (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials,
      /** 기기를 잃어버린 것처럼 패스키를 없앤다 */
      clear: () => cdp.send('WebAuthn.clearCredentials', { authenticatorId }),
    };
  }
  async function trusteeFlow(width, height, hasPrf) {
    const tag = `trustee-${width}-${hasPrf ? 'passkey' : 'phrase-only'}`;
    const bad = (msg) => problems.push(`[${tag}] ${msg}`);
    backends.resetTrustee();
    const v = backends.vault;
    const draft = backends.elections.get('e-i16');
    const { context, page } = await open({ width, height });
    const auth = await virtualAuthenticator(context, page, hasPrf);
    // 저장소에 비밀이 남지 않는지 끝에서 본다
    const storageDump = () =>
      page.evaluate(async () => {
        const dbs = indexedDB.databases ? await indexedDB.databases() : [];
        return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, dbs.map((d) => d.name)]);
      });
    const fillPhrase = async (words) => {
      await page.getByLabel('복구 문구', { exact: true }).fill(words.join(' '));
    };
    /** 보여 준 문구를 읽고, 적었다고 한 뒤, 물어보는 낱말을 채운다 */
    const writeDown = async (shotName) => {
      const list = page.getByRole('list', { name: '복구 문구 낱말' });
      await list.waitFor();
      const words = await list.locator('li span:last-child').allTextContents();
      if (words.length !== 24) bad(`복구 문구가 ${words.length}낱말이에요`);
      if (shotName) await shot(page, `${tag}-${shotName}`);
      await page.getByRole('button', { name: '보관했어요', exact: true }).click();
      await page.getByRole('dialog', { name: '복구 문구를 보관했나요?' }).waitFor();
      if (shotName) await shot(page, `${tag}-${shotName}-dialog`, { full: false });
      await page.getByRole('button', { name: '네, 보관했어요' }).click();
      const asked = await page.getByLabel(/번째 낱말$/).all();
      if (asked.length !== 4) bad(`확인할 낱말 칸이 ${asked.length}개예요`);
      const labels = await page.locator('label span', { hasText: /번째 낱말$/ }).allTextContents();
      const positions = labels.map((t) => Number(t.match(/\d+/)[0]) - 1);
      return { words, positions, asked };
    };

    // 1. 처음 준비: 복구 문구를 적고, 몇 낱말을 다시 쓰고, 패스키를 만든다
    await go(page, '/elections/e-i16/trustee');
    await page.getByText('2번 위원').waitFor();
    await page.getByRole('button', { name: '키 보관 준비하기' }).waitFor();
    await page.getByText('먼저 위에서 키 보관을 준비해 주세요.').waitFor();
    await shot(page, `${tag}-01-intro`);
    await page.getByRole('button', { name: '키 보관 준비하기' }).click();
    const first = await writeDown('02-phrase');
    // 틀린 낱말은 받지 않는다
    for (const [i, input] of first.asked.entries())
      await input.fill(i === 0 ? '지스트' : first.words[first.positions[i]]);
    await page.getByRole('button', { name: '확인하고 패스키 만들기' }).click();
    await page.getByText(`${first.positions[0] + 1}번째 낱말이 달라요`).waitFor();
    await shot(page, `${tag}-03-confirm-wrong`);
    if (v.phrase) bad('낱말이 틀렸는데 보관소가 만들어졌어요');
    await first.asked[0].fill(first.words[first.positions[0]]);
    await page.getByRole('button', { name: '확인하고 패스키 만들기' }).click();
    await page
      .getByText(hasPrf ? '패스키와 복구 문구를 등록했어요.' : '복구 문구만 등록했으니')
      .waitFor();
    await shot(page, `${tag}-04-ready`);
    if (hasPrf !== !!v.passkey) bad(`패스키 등록 여부가 달라요: ${JSON.stringify(v.passkey)}`);
    if (hasPrf !== !!v.phrase.tag) bad('복구 문구 공개키의 인증값이 패스키 유무와 맞지 않아요');
    if (hasPrf && (await auth.credentials()).length !== 1) bad('패스키가 하나가 아니에요');

    // 2. 키 만들기: 맡기고, 되받아 풀어 보고, 공개키를 낸다. 방금 확인했으므로 다시 묻지 않는다
    await page.getByRole('button', { name: '키 만들고 제출', exact: true }).click();
    await page.getByText('공개키를 냈어요. 비밀키는 보관소에 맡겨 두었고').waitFor();
    await page.getByText('맡겨 둠').waitFor();
    await shot(page, `${tag}-05-key-submitted`);
    if (!draft.keys.has(1)) bad('공개키가 서버에 들어가지 않았어요');
    const row = v.rows.find((x) => x.electionId === 'e-i16');
    if (!row || row.h !== draft.election.trustees[1].h)
      bad('보관분이 등록된 공개키의 것이 아니에요');
    if (!!row?.passkey !== hasPrf || !row?.phrase)
      bad('보관분이 등록된 수단 전부로 감싸져 있지 않아요');
    if (!(hasPrf ? row?.passkeyVerifiedAt : row?.phraseVerifiedAt))
      bad('맡긴 뒤 되받아 풀어 본 기록이 없어요');
    // 권하지 않는 덤: 파일로도 내려받기 (예전 형식 그대로)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: '파일로도 내려받기' }).click(),
    ]);
    if (download.suggestedFilename() !== 'gpyo-trustee-key-e-i16-1.json')
      bad(`비밀키 파일 이름: ${download.suggestedFilename()}`);
    const fileKey = JSON.parse(require('node:fs').readFileSync(await download.path(), 'utf8'));
    // 서버로 간 것 어디에도 비밀키와 복구 문구가 없다
    const sent = v.bodies.join('\n');
    if (sent.includes(fileKey.x)) bad('비밀키가 서버로 갔어요');
    if (first.words.some((w) => sent.includes(w))) bad('복구 문구의 낱말이 서버로 갔어요');
    const stored = await storageDump();
    if (stored.includes(fileKey.x) || first.words.filter((w) => stored.includes(w)).length > 2)
      bad('비밀키나 복구 문구가 브라우저 저장소에 남았어요');

    // 3. 보관 확인: 새로 연 화면에서 실제로 풀어 본다
    await page.reload();
    await page.getByText('맡겨 둠').waitFor();
    await page.getByRole('button', { name: '보관 확인' }).click();
    if (hasPrf) {
      await shot(page, `${tag}-06-check`);
      await page.getByRole('button', { name: '패스키로 확인' }).click();
      await page.getByText('패스키로 열어 보니 등록된 공개키와 맞아요.').waitFor();
    } else if (await page.getByRole('button', { name: '패스키로 확인' }).count())
      bad('패스키가 없는 계정에 패스키 버튼이 보여요');
    await page.getByRole('button', { name: '복구 문구로 확인' }).click();
    // 낱말이 모자라거나 목록에 없는 낱말이 있으면 버튼이 눌리지 않는다
    await fillPhrase([...first.words.slice(0, 22), '지스트']);
    await page
      .getByText('낱말 23개를 썼어요. 모두 24개예요. 23번째 낱말은 목록에 없어요.')
      .waitFor();
    if (await page.getByRole('button', { name: '복구 문구로 확인' }).isEnabled())
      bad('낱말이 모자란데 확인 버튼이 눌려요');
    await fillPhrase(first.words);
    await shot(page, `${tag}-07-check-phrase`);
    await page.getByRole('button', { name: '복구 문구로 확인' }).click();
    await page.getByText('복구 문구로 열어 보니 등록된 공개키와 맞아요.').waitFor();
    await shot(page, `${tag}-08-checked`);
    if (!row.phraseVerifiedAt) bad('복구 문구로 확인한 기록이 없어요');

    // 4. 두 번째 선거: 같은 패스키(같은 문구)로 맡긴다. 패스키를 새로 만들지 않는다
    await backends.make(
      'e-j16',
      '제16대 J하우스장 선거',
      'DRAFT',
      draft.opensAt,
      draft.closesAt,
      ['도라지', '기권'],
      {
        trusteeIndex: 0,
        keys: new Set([1, 2]),
        electorate: 120,
      },
    );
    await go(page, '/elections/e-j16/trustee');
    await page.getByText('1번 위원').waitFor();
    if (hasPrf) await page.getByRole('button', { name: '패스키로 키 만들고 제출' }).click();
    else {
      await page.getByRole('button', { name: '복구 문구로 키 만들고 제출' }).click();
      await fillPhrase(first.words);
      await page.getByRole('button', { name: '복구 문구로 키 만들고 제출' }).click();
    }
    await page.getByText('공개키를 냈어요. 비밀키는 보관소에 맡겨 두었고').waitFor();
    await shot(page, `${tag}-09-second-election`);
    if (v.rows.length !== 2) bad(`보관분이 ${v.rows.length}개예요 (2개여야 해요)`);
    if (hasPrf && ((await auth.credentials()).length !== 1 || v.passkey.gen !== 1))
      bad('두 번째 선거에서 패스키가 새로 만들어졌어요');

    // 5. 마감된 선거: 파일로 보관하던 키를 보관소로 옮기고, 보관소에서 꺼내 부분 복호화를 낸다
    const closedKey = backends.trusteeKey(backends.closed, 2);
    const submitShare = async (via) => {
      await page.reload();
      await page.getByText('3번 위원').waitFor();
      await page.getByText('맡겨 둠').waitFor();
      if (via === 'passkey') await page.getByRole('button', { name: '패스키로 열고 제출' }).click();
      else {
        await page.getByRole('button', { name: '복구 문구로 열고 제출' }).click();
        await fillPhrase(first.words);
        await page.getByRole('button', { name: '복구 문구로 열고 제출' }).click();
      }
      await page.getByText('합계에 대한 내 몫을 냈어요').waitFor({ timeout: 120000 });
      if (!backends.closed.decrypted.has(2)) bad(`${via}: 내 몫이 투표함에 들어가지 않았어요`);
    };
    await go(page, '/elections/e-t16/trustee');
    await page.getByText('3번 위원').waitFor();
    await page.getByRole('button', { name: '비밀키 파일 맡기기' }).waitFor();
    await shot(page, `${tag}-10-closed-file-only`);
    await page.getByLabel('맡길 비밀키 파일').setInputFiles({
      name: 'key.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(closedKey)),
    });
    if (hasPrf) await page.getByRole('button', { name: '패스키로 맡기기' }).click();
    else {
      await page.getByRole('button', { name: '복구 문구로 맡기기' }).click();
      await fillPhrase(first.words);
      await page.getByRole('button', { name: '복구 문구로 맡기기' }).click();
    }
    await page.getByText('맡겨 둠').waitFor();
    if (v.bodies.join('\n').includes(closedKey.x)) bad('옮긴 비밀키가 서버로 갔어요');
    await page.reload();
    await page.getByText('맡겨 둠').waitFor();
    await shot(page, `${tag}-11-closed`);
    if (hasPrf) {
      await submitShare('passkey');
      await shot(page, `${tag}-12-decrypted-passkey`);
      backends.closed.decrypted = new Set([0]);
    }
    await submitShare('phrase');
    await shot(page, `${tag}-13-decrypted-phrase`);
    // 예전 방식(파일)도 그대로 된다
    backends.closed.decrypted = new Set([0]);
    await page.reload();
    await page.getByRole('button', { name: '비밀키 파일로 제출' }).waitFor();
    await page.getByLabel('비밀키 파일', { exact: true }).setInputFiles({
      name: 'key.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(closedKey)),
    });
    await page.getByText('합계에 대한 내 몫을 냈어요').waitFor({ timeout: 120000 });
    backends.closed.decrypted = new Set([0]);

    // 6. 복구 문구 바꾸기: 가진 키 셋을 모두 새 문구로 다시 감싼다
    const before = JSON.parse(JSON.stringify(v.rows));
    await page.reload();
    await page.getByRole('button', { name: '복구 문구 바꾸기' }).click();
    await page.getByRole('dialog', { name: '복구 문구를 바꿀까요?' }).waitFor();
    await shot(page, `${tag}-14-phrase-change-dialog`, { full: false });
    await page.getByRole('button', { name: '계속' }).click();
    const second = await writeDown(null);
    for (const [i, input] of second.asked.entries())
      await input.fill(second.words[second.positions[i]]);
    if (!hasPrf) await page.getByLabel(/^지금 쓰는 복구 문구/).fill(first.words.join(' '));
    await shot(page, `${tag}-15-phrase-change`);
    await page.getByRole('button', { name: '확인하고 복구 문구 바꾸기' }).click();
    await page
      .getByText('복구 문구를 바꾸고, 맡겨 둔 키를 모두 새 문구로 다시 잠갔어요.')
      .waitFor();
    await shot(page, `${tag}-16-phrase-changed`);
    if (v.phrase.gen !== 2) bad('복구 문구의 세대가 오르지 않았어요');
    if (v.rows.length !== 3 || v.rows.some((x, i) => x.phrase.ct === before[i].phrase.ct))
      bad('복구 문구를 바꿨는데 다시 감싸지 않은 보관분이 있어요');
    if (v.puts.at(-1).escrows.length !== 3) bad('한 번의 요청에 보관분 셋이 다 들어 있지 않아요');
    // 옛 문구로는 더 열리지 않고, 새 문구로 열린다
    await page.reload();
    await page.getByRole('button', { name: '보관 확인' }).click();
    await page.getByRole('button', { name: '복구 문구로 확인' }).click();
    await fillPhrase(first.words);
    await page.getByRole('button', { name: '복구 문구로 확인' }).click();
    await page.getByText('이 계정의 복구 문구가 아니에요').waitFor();
    await fillPhrase(second.words);
    await page.getByRole('button', { name: '복구 문구로 확인' }).click();
    await page.getByText('복구 문구로 열어 보니 등록된 공개키와 맞아요.').waitFor();

    if (hasPrf) {
      // 7. 기기를 잃어버렸다: 패스키가 없어졌으므로 복구 문구로 확인하고 새 패스키를 만든다
      await auth.clear();
      const oldId = v.passkey.credentialId;
      const wraps = v.rows.map((x) => x.passkey.ct);
      await page.reload();
      await page.getByRole('button', { name: '패스키 바꾸기' }).click();
      await page.getByRole('dialog', { name: '패스키를 바꿀까요?' }).waitFor();
      await shot(page, `${tag}-17-passkey-change-dialog`, { full: false });
      await page.getByRole('button', { name: '계속' }).click();
      await page.getByRole('button', { name: '복구 문구로 확인하고 패스키 바꾸기' }).click();
      await fillPhrase(second.words);
      await shot(page, `${tag}-18-passkey-change`);
      await page.getByRole('button', { name: '복구 문구로 확인하고 패스키 바꾸기' }).click();
      await page
        .getByText('새 패스키를 등록하고, 맡겨 둔 키를 모두 새 패스키로 다시 잠갔어요.')
        .waitFor();
      await shot(page, `${tag}-19-passkey-changed`);
      if (v.passkey.gen !== 2 || v.passkey.credentialId === oldId) bad('패스키가 바뀌지 않았어요');
      if (v.rows.some((x, i) => x.passkey.ct === wraps[i]))
        bad('패스키를 바꿨는데 다시 감싸지 않은 보관분이 있어요');
      if ((await auth.credentials()).length !== 1) bad('패스키가 하나가 아니에요');
      // 새 패스키로 마감된 선거의 몫을 낸다
      await submitShare('passkey');
    } else {
      // 7. PRF 가 없는 기기에서는 패스키를 더할 수 없다. 바뀌는 것도 없다
      await page.reload();
      await page.getByRole('button', { name: '패스키 만들기' }).click();
      await page.getByRole('button', { name: '계속' }).click();
      await page.getByRole('button', { name: '복구 문구로 확인하고 패스키 만들기' }).click();
      await fillPhrase(second.words);
      await page.getByRole('button', { name: '복구 문구로 확인하고 패스키 만들기' }).click();
      await page.getByText('바뀐 것은 없어요.').waitFor();
      await shot(page, `${tag}-17-passkey-unavailable`);
      if (v.passkey) bad('PRF 가 없는데 패스키가 등록됐어요');
    }
    const end = await storageDump();
    if ([fileKey.x, closedKey.x].some((x) => end.includes(x)))
      bad('비밀키가 브라우저 저장소에 남았어요');
    await context.close();
    console.log(`${tag}: ok`);
  }
  for (const hasPrf of [true, false]) {
    await trusteeFlow(390, 844, hasPrf);
    await trusteeFlow(1280, 1040, hasPrf);
  }
  // 뒤의 관리자 화면 점검이 기대하는 상태로 둔다: I하우스는 내 공개키까지, T하우스는 내 몫까지 낸 상태
  backends.resetTrustee();
  backends.elections.get('e-i16').keys.add(1);
  backends.closed.decrypted.add(2);

  // ── 투표자, 넓은 화면 (1280): 선거 안내와 투표 화면의 참고 자료 ──
  {
    const { context, page } = await open({ width: 1280, height: 1040 });
    // 서버가 규칙에 맞지 않는 자료를 주더라도 링크로 만들지 않는다
    const wing = backends.elections.get('e-wing');
    wing.materials = [
      [
        { kind: 'POLICY', title: '정책자료집', url: 'javascript:alert(1)' },
        { kind: 'POSTER', title: '포스터', url: 'http://materials.gpyo.test/poster.png' },
        { kind: 'OTHER', title: '공약', url: `${MATERIALS}/wing/pledge` },
      ],
    ];
    await go(page, '/elections/e-wing');
    await page.getByText('WING 회장 선거').waitFor();
    await checkMaterialLinks(page, 'voter-1280-03b-detail-unsafe-dropped', 1);
    wing.materials = [];

    await go(page, '/elections/e-rule');
    await page.getByRole('button', { name: '투표하기' }).waitFor();
    await checkMaterialLinks(page, 'voter-1280-03c-detail-yes-no', 2);
    await shot(page, 'voter-1280-03c-detail-yes-no');
    await page.getByRole('button', { name: '투표하기' }).click();
    await page.getByRole('radiogroup').waitFor();
    await page.getByRole('radio').first().check({ force: true });
    await checkMaterialLinks(page, 'voter-1280-04c-ballot-yes-no', 2);
    await shot(page, 'voter-1280-04c-ballot-yes-no');
    backends.elections.get('e-rule').eligible = false;
    await go(page, '/elections/e-rule/not-eligible');
    await page.getByRole('button', { name: '이의신청 보내기' }).waitFor();
    await shot(page, 'voter-1280-10-not-eligible');
    backends.elections.get('e-rule').eligible = true;
    backends.elections.get('e-rule').issued.delete(SESSION.token);
    await context.close();
  }

  // ── 단체: 확인 표시, 빈 첫 화면, 단체 만들기 (390, 1280) ──
  for (const [label, width, height] of [
    ['390', 390, 844],
    ['1280', 1280, 1040],
  ]) {
    const { context, page } = await open({ width, height });
    const badge = page.getByRole('img', { name: '확인된 단체' });
    await go(page, '/');
    await page.getByText('제16대 G하우스장 선거').first().waitFor();
    await page.getByRole('link', { name: '투표 만들기' }).waitFor();
    if ((await badge.count()) === 0) problems.push('[org] 첫 화면에 확인 표시가 없어요');
    // 확인 전인 단체(WING)의 선거에는 표시가 붙지 않는다
    const wingRow = page.getByRole('link').filter({ hasText: 'WING 회장 선거' });
    await wingRow.getByText('WING', { exact: true }).waitFor();
    if (await wingRow.getByRole('img', { name: '확인된 단체' }).count())
      problems.push('[org] 확인 전인 단체에 확인 표시가 붙었어요');
    await shot(page, `org-${label}-01-home-verified`);
    await go(page, '/elections/e-rule');
    await badge.waitFor();
    await shot(page, `org-${label}-02-detail-verified`);
    await go(page, '/elections/e-wing');
    await page.getByText('WING', { exact: true }).waitFor();
    if (await badge.count())
      problems.push('[org] 확인 전인 단체의 선거 상세에 확인 표시가 붙었어요');

    // 내게 온 선거도, 관리하는 단체도 없는 사람
    backends.access.noElections = true;
    backends.access.mine = [];
    await go(page, '/');
    await page.getByRole('heading', { name: '아직 열린 투표가 없어요' }).waitFor();
    if (await page.getByRole('link', { name: '관리', exact: true }).count())
      problems.push('[org] 권한이 없는데 관리 링크가 보여요');
    await shot(page, `org-${label}-03-home-empty`);
    await page.getByRole('link', { name: '투표 만들기' }).last().click();
    await page.getByRole('heading', { name: /투표를 열 단체를/ }).waitFor();
    await shot(page, `org-${label}-04-create-org`);
    await page.getByRole('button', { name: '단체 만들기' }).click();
    await page.getByText('단체 이름을 2자 이상 적어 주세요.').waitFor();
    // 한도 10개를 다 쓴 사람: 만들 수 없고, 한도를 늘려 달라고 요청할 수 있다
    backends.access.quota.used = 10;
    await go(page, '/create');
    await page.getByRole('heading', { name: '만들 수 있는 단체 10개를 다 썼어요' }).waitFor();
    if (!(await page.getByRole('button', { name: '단체 만들기' }).isDisabled()))
      problems.push('[org] 한도를 다 썼는데 단체 만들기를 누를 수 있어요');
    const ask = page.getByRole('button', { name: '한도 늘려 달라고 요청하기' });
    await ask.click();
    await page.getByText('왜 더 필요한지 적어 주세요.').waitFor();
    await page.getByLabel('바라는 단체 수').fill('10');
    await ask.click();
    await page.getByText('지금 한도인 10개보다 큰 수를 적어 주세요.').waitFor();
    await page.getByLabel('바라는 단체 수').fill('20');
    await page.getByLabel('사유').fill('학과 행사마다 단체를 따로 두려고 해요.');
    await shot(page, `org-${label}-04b-create-org-limit`);
    await ask.click();
    await page.getByText(/한도를 20개로 늘려 달라고/).waitFor();
    if (backends.access.quota.request?.requested !== 20)
      problems.push('[org] 한도 요청이 서버에 가지 않았어요');
    if (JSON.stringify(backends.access.audit).includes('학과 행사'))
      problems.push('[org] 한도 요청의 사유가 감사 로그에 남았어요');
    if (await ask.count()) problems.push('[org] 대기 중인 요청이 있는데 또 요청할 수 있어요');
    await shot(page, `org-${label}-04c-quota-pending`);
    // 반려되면 운영진의 말이 보이고 다시 요청할 수 있다
    Object.assign(backends.access.quota.request, {
      status: 'REJECTED',
      note: '어디에 쓰는지 조금 더 알려 주세요.',
    });
    await go(page, '/create');
    await page.getByText('운영진의 말: 어디에 쓰는지 조금 더 알려 주세요.').waitFor();
    await ask.waitFor();
    await shot(page, `org-${label}-04d-quota-rejected`);
    // 승인되면 한도가 늘고 다시 만들 수 있다
    Object.assign(backends.access.quota, { quota: 20 });
    Object.assign(backends.access.quota.request, { status: 'APPROVED', granted: 20, note: null });
    await go(page, '/create');
    await page.getByText('단체는 20개까지 만들 수 있어요. 지금까지 10개를 만들었어요.').waitFor();
    await page.getByLabel('단체 이름').fill('  지스트 보드게임 동아리 ');
    await page.getByRole('button', { name: '단체 만들기' }).click();
    // 만든 사람이 관리자가 되고, 명단부터 만들도록 관리 화면으로 간다
    await page.getByRole('heading', { name: '명단을 만들어 주세요' }).waitFor();
    const made = backends.access.orgs[backends.access.orgs.length - 1];
    if (made.name !== '지스트 보드게임 동아리')
      problems.push(`[org] 만든 단체의 이름: ${JSON.stringify(made.name)}`);
    if (!backends.access.mine.some((g) => g.role === 'ORG_ADMIN' && g.resourceId === made.id))
      problems.push('[org] 단체를 만들었는데 관리자 권한이 없어요');
    await shot(page, `org-${label}-05-after-create`);
    // 이제 관리하는 단체가 있으므로 "투표 만들기"는 새 선거 화면으로 간다
    await go(page, '/create');
    await page.getByText('투표 규칙을 정해 주세요').waitFor();
    backends.access.reset();

    // 로그아웃: 먼저 묻고, 취소하면 그대로, 확인하면 로그인 화면으로
    await go(page, '/');
    const logout = page.getByRole('button', { name: '로그아웃', exact: true });
    await logout.click();
    const dialog = page.getByRole('dialog', { name: '로그아웃할까요?' });
    await dialog.waitFor();
    if ((await dialog.getAttribute('aria-modal')) !== 'true')
      problems.push('[logout] 확인 창에 aria-modal 이 없어요');
    if (!(await dialog.evaluate((el) => el.contains(document.activeElement))))
      problems.push('[logout] 확인 창이 열렸는데 초점이 안으로 가지 않았어요');
    await shot(page, `org-${label}-06-logout-confirm`);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await logout.click();
    await dialog.getByRole('button', { name: '취소' }).click();
    await dialog.waitFor({ state: 'detached' });
    if (!(await page.evaluate(() => sessionStorage.length + localStorage.length)))
      problems.push('[logout] 취소했는데 저장된 것이 없어요');
    await page.getByText('제16대 G하우스장 선거').first().waitFor();
    await logout.click();
    await dialog.getByRole('button', { name: '로그아웃' }).click();
    await page.getByRole('button', { name: '인포팀 계정으로 계속하기' }).waitFor();
    if (await logout.count()) problems.push('[logout] 확인했는데 로그아웃되지 않았어요');
    await context.close();
  }

  // ── 순위 선택 선거 (390, 1280): 투표, 확인, 표 열어 보기, 결과 ──
  for (const [label, width, height] of [
    ['390', 390, 844],
    ['1280', 1280, 1040],
  ]) {
    const { context, page } = await open({ width, height });
    const sc40 = backends.sc40;
    const boardBefore = sc40.board.entries.length;
    await go(page, '/elections/e-sc40');
    await page.getByText('비밀투표 · 순위 선택').waitFor();
    await checkMaterialLinks(page, `ranked-${label}-01-detail`, 4);
    await shot(page, `ranked-${label}-01-detail`);
    await page.getByRole('button', { name: '투표하기' }).click();
    const first = page.getByRole('radiogroup', { name: '1순위' });
    const second = page.getByRole('radiogroup', { name: '2순위' });
    await first.waitFor();
    const next = page.getByRole('button', { name: '다음' });
    // 1순위를 고르기 전에는 2순위를 고를 수 없다
    if ((await second.getByRole('radio', { disabled: true }).count()) !== 5)
      problems.push(`[ranked] ${label}: 1순위를 고르기 전인데 2순위를 고를 수 있어요`);
    await shot(page, `ranked-${label}-02-ballot-empty`);
    await first.getByRole('radio', { name: /이산들/ }).check({ force: true });
    // 같은 후보는 두 번 고를 수 없고, 2순위를 정하기 전에는 넘어갈 수 없다
    if (!(await second.getByRole('radio', { name: /이산들/ }).isDisabled()))
      problems.push(`[ranked] ${label}: 1순위로 고른 후보를 2순위로도 고를 수 있어요`);
    if ((await second.getByRole('radio', { disabled: true }).count()) !== 1)
      problems.push(`[ranked] ${label}: 2순위에서 고를 수 없는 후보는 한 명이어야 해요`);
    if (!(await next.isDisabled()))
      problems.push(`[ranked] ${label}: 2순위를 정하지 않았는데 넘어갈 수 있어요`);
    // 2순위를 비워 두는 것도 직접 고른다
    await second.getByRole('radio', { name: /2순위는 비워 둘게요/ }).check({ force: true });
    await page.getByText('1순위 후보가 탈락하면 내 표는 그 뒤로 세지 않아요.').first().waitFor();
    await next.click();
    await page.getByText('이대로 제출할까요?').waitFor();
    await page.getByText('비워 뒀어요').waitFor();
    await shot(page, `ranked-${label}-03-confirm-first-only`);
    // 되돌아가면 고른 내용이 그대로 있다. 이번에는 자판만으로 2순위를 고른다.
    await page.getByRole('link', { name: '다시 고르기' }).click();
    await first.waitFor();
    if (!(await first.getByRole('radio', { name: /이산들/ }).isChecked()))
      problems.push(`[ranked] ${label}: 되돌아왔더니 1순위가 지워졌어요`);
    if (!(await second.getByRole('radio', { name: /2순위는 비워 둘게요/ }).isChecked()))
      problems.push(`[ranked] ${label}: 되돌아왔더니 2순위를 비워 둔 것이 지워졌어요`);
    await second.getByRole('radio', { name: /2순위는 비워 둘게요/ }).focus();
    // 위쪽 화살표: 최구름 → (이산들은 건너뛴다) → 박바다 → 김하늘
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    if (!(await second.getByRole('radio', { name: /김하늘/ }).isChecked()))
      problems.push(`[ranked] ${label}: 화살표 키로 2순위를 고르지 못했어요`);
    const announced = await page.getByRole('status').textContent();
    if (announced !== '1순위는 이산들, 2순위는 김하늘이에요.')
      problems.push(`[ranked] ${label}: 화면 읽기 프로그램에 알리는 말: ${announced}`);
    await checkMaterialLinks(page, `ranked-${label}-04-ballot`, 4);
    await shot(page, `ranked-${label}-04-ballot`);
    await page.keyboard.press('Enter');
    await page.getByText('이대로 제출할까요?').waitFor();
    for (const text of ['1순위', '2순위', '이산들', '김하늘'])
      await page.getByText(text, { exact: true }).first().waitFor();
    await shot(page, `ranked-${label}-05-confirm`);
    await page.getByRole('button', { name: '표 열어 보기' }).click();
    await page.getByText('고른 그대로 암호화돼 있었어요').waitFor();
    await page.getByText('열어 본 내용').click();
    await page.getByText('1순위 이산들, 2순위 김하늘').waitFor();
    await shot(page, `ranked-${label}-06-confirm-opened`);
    await page.getByRole('button', { name: '제출하기' }).click();
    await page.getByText('투표가 완료됐어요').waitFor();
    await page.getByText('투표함 등록 완료').waitFor();
    await shot(page, `ranked-${label}-07-done`);
    if (sc40.board.entries.length !== boardBefore + 1)
      problems.push(`[ranked] ${label}: 투표함에 표가 한 장 들어가야 해요`);
    // 다음 폭에서 같은 사람이 다시 투표할 수 있게 발급 기록만 지운다
    sc40.issued.delete(SESSION.token);

    // 결과: 당선자, 단계별 설명, 접어 둔 조합별 표 수
    const pagesBefore = backends.log.filter((c) => c.to === 'box' && /from=/.test(c.query)).length;
    await go(page, '/elections/e-sc39/result');
    await page.getByText('박바다 당선').waitFor();
    for (const text of [
      '과반인 6표 이상을 얻은 후보가 없어서, 표가 가장 적은 최구름이 탈락했어요.',
      '이산들의 표 가운데 2표는 다음 순위로 적힌 박바다에게 옮겨 갔어요.',
      '1표는 다음 순위가 비어 있거나 이미 탈락한 후보여서, 다음 단계부터 세지 않아요.',
      '박바다가 10표 가운데 6표를 얻어 과반인 6표 이상을 채웠어요.',
    ])
      await page.getByText(text).waitFor();
    if (await page.getByText('1순위 이산들, 2순위 박바다').isVisible())
      problems.push(`[ranked] ${label}: 조합별 표 수가 처음부터 펼쳐져 있어요`);
    await shot(page, `ranked-${label}-08-result`);
    await page.getByText('순위 조합별 표 수 보기').click();
    await page.getByText('1순위 이산들, 2순위 박바다').waitFor();
    await shot(page, `ranked-${label}-08b-result-tuples`);
    await page.getByRole('button', { name: '결과 직접 검증하기' }).click();
    await page.getByText('다시 집계한 결과가 발표와 같아요').waitFor({ timeout: 120000 });
    await page.getByText('1순위 기준 김하늘 4 · 박바다 3 · 이산들 3 · 최구름 1').waitFor();
    await shot(page, `ranked-${label}-08c-result-verified`);
    // 게시판은 다섯 건씩 세 쪽으로 나눠 받는다
    const pages = backends.log
      .filter((c) => c.to === 'box' && /from=/.test(c.query))
      .slice(pagesBefore)
      .map((c) => c.query);
    if (pages.join() !== 'from=0,from=5,from=10')
      problems.push(`[ranked] ${label}: 게시판을 나눠 받은 순서: ${pages.join()}`);
    await context.close();
  }

  // ── 관리자 (1280, 390) ──
  for (const [label, width, height] of [
    ['1280', 1280, 1040],
    ['390', 390, 844],
  ]) {
    const { context, page } = await open({ width, height });
    await go(page, '/admin');
    await page.getByRole('heading', { name: '선거 관리' }).waitFor();
    await page.getByText('제15대 C하우스장 선거').waitFor();
    await shot(page, `admin-${label}-01-dashboard`);
    await go(page, '/admin/elections/new');
    await page.getByText('투표 규칙을 정해 주세요').waitFor();
    await page.getByRole('radio', { name: '투표권자만' }).click();
    await shot(page, `admin-${label}-02-settings`);
    // 후보별 참고 자료: 줄을 더하고, 잘못 적은 주소는 그 자리에서 알려 준다
    await page.getByLabel('선거 이름').fill('제16대 I하우스장 선거');
    await page.getByLabel('후보 (한 줄에 하나, 기호순)').fill('나목련\n도라지');
    await page.getByLabel('명단 버전').selectOption('gv3');
    await page.getByRole('button', { name: '나목련 자료 추가' }).click();
    await page.getByLabel('나목련 자료 1 제목').fill('정책자료집');
    await page.getByLabel('나목련 자료 1 주소').fill(`${MATERIALS}/mokryeon/policy.pdf`);
    await page.getByRole('button', { name: '나목련 자료 추가' }).click();
    await page.getByLabel('나목련 자료 2 종류').selectOption('POSTER');
    await page.getByLabel('나목련 자료 2 제목').fill('나목련 선거 포스터');
    await page.getByLabel('나목련 자료 2 주소').fill('http://materials.gpyo.test/poster.png');
    await page.getByRole('button', { name: '도라지 자료 추가' }).click();
    await page.getByLabel('도라지 자료 1 종류').selectOption('OTHER');
    await page.getByLabel('도라지 자료 1 제목').fill('공약 소개 영상');
    await page.getByText('주소는 https:// 로 시작해야 해요.', { exact: true }).waitFor();
    await page.getByRole('button', { name: '초안 만들기' }).click();
    await page.getByText('참고 자료를 확인해 주세요: 나목련, 도라지').waitFor();
    await page.getByText('주소를 적어 주세요.').waitFor();
    await shot(page, `admin-${label}-02b-settings-materials`);
    if (backends.created.length)
      problems.push('[materials] 잘못된 자료가 있는데 초안을 만들었어요');
    await page
      .getByLabel('나목련 자료 2 주소')
      .fill(`${MATERIALS.replace('https', 'HTTPS')}/mokryeon/poster.png`);
    await page.getByRole('button', { name: '도라지 자료 1 삭제' }).click();
    await page.getByRole('button', { name: '초안 만들기' }).click();
    await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
    const sent = JSON.stringify(backends.created.pop()?.contests[0].options);
    const want = JSON.stringify([
      {
        label: '나목련',
        number: 1,
        detail: {
          materials: [
            { kind: 'POLICY', title: '정책자료집', url: `${MATERIALS}/mokryeon/policy.pdf` },
            {
              kind: 'POSTER',
              title: '나목련 선거 포스터',
              url: `${MATERIALS}/mokryeon/poster.png`,
            },
          ],
        },
      },
      { label: '도라지', number: 2 },
      { label: '기권' },
    ]);
    if (sent !== want) problems.push(`[materials] 초안 본문의 선택지: ${sent}`);
    // 순위 선택: 세는 방법 설명과 기준 두 가지가 보이고, 후보가 3명 이상이어야 만들어진다
    await go(page, '/admin/elections/new');
    await page.getByText('투표 규칙을 정해 주세요').waitFor();
    await page.getByRole('radio', { name: '순위 선택' }).click();
    await page.getByText('순위 선택은 이렇게 세요').waitFor();
    await page.getByLabel('선거 이름').fill('제40대 총학생회장단 선거');
    await page.getByLabel('후보 (한 줄에 하나, 기호순)').fill('김하늘\n박바다\n이산들');
    await page.getByLabel('명단 버전').selectOption('gv3');
    await page.getByRole('button', { name: '김하늘 자료 추가' }).click();
    await page.getByLabel('김하늘 자료 1 제목').fill('정책자료집');
    await page.getByLabel('김하늘 자료 1 주소').fill(`${MATERIALS}/sc40/0/policy.pdf`);
    await page.getByLabel('가장 적은 표가 같을 때').selectOption('lookback');
    await page.getByLabel('과반을 따지는 기준').selectOption('valid');
    await shot(page, `admin-${label}-02c-settings-ranked`);
    await page.getByLabel('후보 (한 줄에 하나, 기호순)').fill('김하늘\n박바다');
    await page.getByRole('button', { name: '초안 만들기' }).click();
    await page.getByText('순위 선택은 후보가 3명 이상일 때 쓸 수 있어요.').waitFor();
    if (backends.created.length) problems.push('[ranked] 후보 2명인 순위 선택 초안을 만들었어요');
    await page.getByLabel('후보 (한 줄에 하나, 기호순)').fill('김하늘\n박바다\n이산들');
    await page.getByRole('button', { name: '초안 만들기' }).click();
    await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
    {
      const body = JSON.stringify(backends.created.pop()?.contests);
      const wanted = JSON.stringify([
        {
          title: '제40대 총학생회장단 선거',
          type: 'RANKED',
          options: [
            {
              label: '김하늘',
              number: 1,
              detail: {
                materials: [
                  { kind: 'POLICY', title: '정책자료집', url: `${MATERIALS}/sc40/0/policy.pdf` },
                ],
              },
            },
            { label: '박바다', number: 2 },
            { label: '이산들', number: 3 },
          ],
          ranked: { allowBlank: true, denominator: 'valid', tieBreak: 'lookback' },
        },
      ]);
      if (body !== wanted) problems.push(`[ranked] 초안 본문의 문항: ${body}`);
    }
    await go(page, '/admin/roster');
    await page.getByRole('heading', { name: '2026-2 하우스 거주자' }).waitFor();
    await page.getByLabel('명단 파일').setInputFiles({
      name: '거주자명단_0112.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('학번,이름\n20245001,김지스트\n'),
    });
    await page.getByRole('button', { name: '미리 보기' }).click();
    await page.getByText('저장하면 이렇게 돼요').waitFor();
    await page.getByText('214행').waitFor();
    await shot(page, `admin-${label}-03-roster-preview`);
    await page.getByRole('button', { name: /로 저장$/ }).click();
    await page.getByText(/로 저장했어요$/).waitFor();
    await shot(page, `admin-${label}-03b-roster-saved`);
    const posts = backends.log
      .filter((c) => c.path === '/v1/groups/g1/versions' && c.method === 'POST')
      .slice(-2)
      .map((c) => c.query);
    if (posts.join('|') !== 'dryRun=true|')
      problems.push(`[roster] 미리 보기는 dryRun, 저장은 그대로 올려야 해요: ${posts.join('|')}`);
    await go(page, '/admin/elections/e-i16');
    await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
    await shot(page, `admin-${label}-04a-draft`);
    await go(page, '/admin/elections/e-g16');
    await page.getByText('투표가 진행 중이에요').waitFor();
    await shot(page, `admin-${label}-04-monitor`);
    await go(page, '/admin/elections/e-t16/tally');
    await page.getByRole('heading', { name: '개표 위원 1명이 더 필요해요' }).waitFor();
    await shot(page, `admin-${label}-05-tally`);
    // 순위 선택 개표: 공표 전 결과를 보여 주고, 가장 적은 표가 같으면 탈락할 후보를 정하게 한다
    backends.cl7.tieOrder = null;
    await go(page, '/admin/elections/e-cl7/tally');
    await page.getByRole('heading', { name: '결과를 공표할 수 있어요' }).waitFor();
    await page.getByText('탈락할 후보를 정해 주세요').waitFor();
    await page.getByText('동률이라 선거관리 기구의 결정이 필요해요').waitFor();
    await shot(page, `admin-${label}-05b-tally-ranked-tie`);
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: '박바다 탈락' }).click();
    await page.getByText('김하늘 당선').waitFor();
    await page.getByText('선거관리 기구가 정한 순서대로 탈락시켰어요').waitFor();
    if (await page.getByText('탈락할 후보를 정해 주세요').count())
      problems.push('[ranked] 동률을 정했는데 아직 정하라고 해요');
    if (JSON.stringify(backends.cl7.tieOrder) !== '[1]')
      problems.push(`[ranked] 서버에 간 탈락 순서: ${JSON.stringify(backends.cl7.tieOrder)}`);
    await shot(page, `admin-${label}-05c-tally-ranked-decided`);
    await go(page, '/admin/approvals');
    await page.getByRole('heading', { name: '수동 승인' }).waitFor();
    await page.getByText('윤새봄').waitFor();
    await shot(page, `admin-${label}-06-approvals`);
    // 수동 승인: 1280 에서는 승인, 390 에서는 반려(이유가 있어야 눌린다)
    {
      const approve = label === '1280';
      const before = backends.requests.inbox.filter((x) => x.status === 'PENDING').length;
      const row = page
        .getByRole('listitem')
        .filter({ hasText: approve ? '윤새봄' : '남궁하늘바다' });
      await row.getByRole('button', { name: approve ? '승인' : '반려', exact: true }).click();
      const confirm = row.getByRole('button', {
        name: approve ? '승인하고 명부에 추가' : '반려하기',
      });
      if (!approve && !(await confirm.isDisabled()))
        problems.push('[approvals] 이유 없이 반려할 수 있다');
      await row
        .getByRole('textbox')
        .fill(approve ? '입사 확인했어요.' : '아직 I하우스 거주자로 확인돼요.');
      await shot(page, `admin-${label}-06b-approvals-deciding`);
      await confirm.click();
      await row.getByText(approve ? '승인' : '반려', { exact: true }).waitFor();
      await confirm.waitFor({ state: 'detached' });
      const after = backends.requests.inbox.filter((x) => x.status === 'PENDING').length;
      if (after !== before - 1) problems.push(`[approvals] 처리되지 않았다 (${label})`);
      await shot(page, `admin-${label}-06c-approvals-decided`);
    }
    // 권한과 감사 로그: 단체 관리자
    await go(page, '/admin/access');
    await page.getByText('나목련').waitFor();
    await page.getByLabel('감사 로그를 볼 범위').selectOption('e-g16');
    await page.getByText('선거를 확정했어요').waitFor();
    await page.getByRole('link', { name: '단체 화면으로 가기' }).waitFor();
    await shot(page, `admin-${label}-07-access`);
    // 역할 비교표: 접혀 있다가 누르면 펼쳐진다.
    const matrix = page.getByText('역할마다 할 수 있는 일 비교하기');
    if (await page.getByRole('table', { name: '역할별로 할 수 있는 일' }).isVisible())
      problems.push(`[access ${label}] 역할 비교표가 처음부터 펼쳐져 있어요`);
    await matrix.click();
    await page.getByRole('table', { name: '역할별로 할 수 있는 일' }).waitFor();
    const marks = await page.getByLabel('할 수 있어요').count();
    if (marks !== 34) problems.push(`[access ${label}] 역할 비교표의 표시 수가 달라요: ${marks}`);
    await shot(page, `admin-${label}-07x-access-roles`);
    await matrix.click();
    {
      const give = page.getByRole('button', { name: '권한 주기' });
      await page.getByLabel('학번', { exact: true }).fill('20249999');
      await give.click();
      await page.getByText(/찾지 못했어요/).waitFor();
      // 서버가 403 으로 거부하면 무엇이 안 되는지 알려 준다
      await page.getByLabel('학번', { exact: true }).fill('20245003');
      await give.click();
      await page.getByText('내가 가진 것보다 큰 권한은 줄 수 없어요.').waitFor();
      await shot(page, `admin-${label}-07b-access-refused`);
      await page.getByLabel('역할', { exact: true }).selectOption('ELECTION_ADMIN');
      await give.click();
      await page.getByText('도라지님에게 선거 관리자 역할을 줬어요.').waitFor();
      const revoke = page.getByRole('button', { name: '도라지 선거 관리자 회수' });
      await revoke.waitFor();
      await shot(page, `admin-${label}-07c-access-granted`);
      page.once('dialog', (d) => d.accept());
      await revoke.click();
      await revoke.waitFor({ state: 'detached' });
      const calls = backends.log.filter((c) => c.to === 'api' && c.path.startsWith('/v1/grants'));
      if (calls[calls.length - 1]?.method !== 'GET' || !calls.some((c) => c.method === 'DELETE'))
        problems.push('[access] 회수한 뒤에 목록을 새로 받지 않았어요');
    }
    // 단체: 단체 관리자. 이름 바꾸기, 관리자 더하기와 회수, 만들 수 있는 수
    await go(page, '/admin/orgs');
    await page.getByRole('heading', { name: '단체', exact: true }).waitFor();
    await page.getByText('10개 중 1개').waitFor();
    await page.getByRole('button', { name: '하우스연합회 관리자 김지스트 권한 회수' }).waitFor();
    if (await page.getByRole('heading', { name: '모든 단체' }).count())
      problems.push('[orgs] 시스템 관리자가 아닌데 모든 단체 목록이 보여요');
    if (await page.getByRole('heading', { name: '단체 수 한도 요청' }).count())
      problems.push('[orgs] 시스템 관리자가 아닌데 한도 요청 심사가 보여요');
    await shot(page, `admin-${label}-08-orgs`);
    {
      const addId = page.getByLabel('하우스연합회 관리자로 더할 사람의 학번');
      await addId.fill('20245002');
      await page.getByRole('button', { name: '관리자 더하기' }).click();
      await page.getByText('나목련 님을 단체 관리자로 더했어요.').waitFor();
      const revoke = page.getByRole('button', { name: '하우스연합회 관리자 나목련 권한 회수' });
      await revoke.waitFor();
      page.once('dialog', (d) => d.accept());
      await revoke.click();
      await revoke.waitFor({ state: 'detached' });
      // 확인된 단체가 이름을 바꾸면 표시가 떨어진다고 미리 알려 준다
      await page.getByRole('button', { name: '하우스연합회 이름 바꾸기' }).click();
      const newName = page.getByLabel('하우스연합회 새 이름');
      await newName.fill('가');
      await page.getByText('단체 이름을 2자 이상 적어 주세요.').waitFor();
      await newName.fill('하우스 연합회');
      await page.getByText(/이름을 바꾸면 확인 표시가 떨어져요/).waitFor();
      await shot(page, `admin-${label}-08b-orgs-rename`);
      page.once('dialog', (d) => d.accept());
      await page.getByRole('button', { name: '이름 저장' }).click();
      await page.getByRole('button', { name: '하우스 연합회 이름 바꾸기' }).waitFor();
      const renamed = backends.access.orgs.find((o) => o.id === 'org1');
      if (renamed.name !== '하우스 연합회' || renamed.verified)
        problems.push(`[orgs] 이름 바꾸기가 서버에 반영되지 않았어요: ${JSON.stringify(renamed)}`);
      await page.getByRole('link', { name: '새 단체 만들기' }).click();
      await page.getByRole('heading', { name: /투표를 열 단체를/ }).waitFor();
      backends.access.reset();
    }
    // 단체: 시스템 관리자. 한도 요청 심사와 확인 표시
    backends.access.mine = [backends.access.orgAdminGrant, backends.access.systemAdminGrant];
    await go(page, '/admin/orgs');
    await page.getByRole('heading', { name: '단체 수 한도 요청' }).waitFor();
    await page.getByText(/시스템 관리자는 단체 수에 한도가 없어요/).waitFor();
    await page.getByRole('button', { name: '지스트 사진 동아리 확인 표시 붙이기' }).click();
    await page.getByRole('button', { name: '지스트 사진 동아리 확인 표시 떼기' }).waitFor();
    if (!backends.access.orgs.find((o) => o.id === 'org-photo').verified)
      problems.push('[orgs] 확인 표시가 서버에 반영되지 않았어요');
    {
      const approve = page.getByRole('button', { name: '나목련 한도 요청 승인' });
      const reject = page.getByRole('button', { name: '나목련 한도 요청 반려' });
      if (!(await reject.isDisabled())) problems.push('[orgs] 말 없이 반려할 수 있어요');
      await page.getByLabel('나목련 줄 한도').fill('25');
      await page.getByText('줄 한도는 10개보다 크고 20개 이하여야 해요.').waitFor();
      if (!(await approve.isDisabled()))
        problems.push('[orgs] 요청한 수보다 많이 승인할 수 있어요');
      await page.getByLabel('나목련 줄 한도').fill('15');
      await page.getByLabel('나목련 남길 말').fill('우선 15개까지 늘려 드려요.');
      await shot(page, `admin-${label}-08c-orgs-system`);
      await approve.click();
      await page.getByText('기다리는 요청이 없어요.').waitFor();
      await page.getByText('15개로 늘렸어요').first().waitFor();
      const done = backends.access.quotaInbox.find((x) => x.id === 'qr1');
      if (done.status !== 'APPROVED' || done.granted !== 15)
        problems.push(`[orgs] 한도 승인이 서버에 반영되지 않았어요: ${JSON.stringify(done)}`);
      if (JSON.stringify(backends.access.audit).includes('우선 15개'))
        problems.push('[orgs] 처리 메모가 감사 로그에 남았어요');
      await shot(page, `admin-${label}-08d-orgs-approved`);
    }
    // 권한과 감사 로그: 시스템 관리자. 전체 기록, 체인 확인
    await go(page, '/admin/access');
    await page.getByRole('button', { name: '체인 확인' }).click();
    await page.getByText('이상 없음').waitFor();
    await page.getByRole('button', { name: '이전 50줄 더 보기' }).click();
    await page.getByText('#1', { exact: true }).waitFor();
    await page.getByLabel('권한을 볼 범위').selectOption('SYSTEM');
    await page.getByRole('cell', { name: '시스템 관리자', exact: true }).waitFor();
    await shot(page, `admin-${label}-07d-access-system`);
    backends.access.reset();
    await context.close();
  }

  // ── 명단: 학번 가리기, 이름 바꾸기, 양식, 삭제 (390, 1280) ──
  for (const [label, width, height] of [
    ['390', 390, 844],
    ['1280', 1280, 1040],
  ]) {
    const { context, page } = await open({ width, height });
    await rosterScenario({ page, go, shot, problems, backends, label });
    await context.close();
  }

  // ── 명단: 하우스 사이트에서 가져오기 (390, 1280) ──
  await checkOpenerPolicy({ web: WEB, problems });
  for (const [label, width, height] of [
    ['390', 390, 844],
    ['1280', 1280, 1040],
  ]) {
    const { context, page } = await open({ width, height });
    await houseScenario({ context, page, go, shot, problems, backends, house, label, web: WEB });
    await context.close();
  }

  // ── 요청 점검 ──
  const boxCalls = backends.log.filter((c) => c.to === 'box');
  const leaking = boxCalls.filter(
    (c) => 'authorization' in c.headers || 'cookie' in c.headers || 'referer' in c.headers,
  );
  if (!boxCalls.some((c) => c.path.endsWith('/ballots')))
    problems.push('[box] 표 제출 요청이 없었어요');
  for (const c of leaking)
    problems.push(
      `[box] ${c.method} ${c.path} 에 식별 헤더가 붙었어요: ${Object.keys(c.headers).join(', ')}`,
    );
  const tokenCalls = backends.log.filter((c) => c.to === 'api' && c.path.endsWith('/token'));
  if (!tokenCalls.every((c) => c.headers.authorization))
    problems.push('[api] 투표권 발급 요청에 세션이 없어요');

  // ── 서비스 워커: 앱 셸만 담고, 다른 출처 요청은 건드리지 않는다 ──
  {
    const { context, page } = await open({ width: 390, height: 844, serviceWorkers: 'allow' });
    await go(page, '/');
    await swReady(page);
    await page.reload();
    await page.getByText('제16대 G하우스장 선거').first().waitFor();
    const cached = await page.evaluate(async () => {
      const urls = [];
      for (const key of await caches.keys())
        for (const req of await (await caches.open(key)).keys()) urls.push(req.url);
      return urls;
    });
    const foreign = cached.filter((u) => !u.startsWith(`${WEB}/`));
    const dynamic = cached.filter(
      (u) =>
        !/^\/(assets\/|icons\/|img\/|index\.html$|favicon\.svg$|manifest\.webmanifest$)/.test(
          new URL(u).pathname,
        ),
    );
    if (!cached.some((u) => u.endsWith('/index.html')))
      problems.push('[sw] index.html 이 캐시에 없어요');
    if (foreign.length || dynamic.length)
      problems.push(`[sw] 캐시에 들어가면 안 되는 주소: ${[...foreign, ...dynamic].join(', ')}`);
    console.log(`service worker: ${cached.length} files cached, all same-origin static files`);
    await context.close();
  }
  {
    // 오프라인에서도 앱 셸이 뜬다. (요청 가로채기를 켜면 내비게이션이 서비스 워커를 거치지 않으므로 여기서는 끈다.)
    const { context, page } = await open({
      width: 390,
      height: 844,
      serviceWorkers: 'allow',
      signedIn: false,
      mocked: false,
    });
    await go(page, '/');
    await swReady(page);
    // 글꼴 조각은 처음 쓸 때 담기므로, 워커가 맡은 뒤 한 번 더 연다
    await page.reload();
    await page.getByText('인포팀 계정으로 계속하기').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await page.reload();
    await page.getByText('인포팀 계정으로 계속하기').waitFor();
    await shot(page, 'pwa-offline-shell');
    console.log('service worker: app shell loads offline');
    await context.close();
  }

  await browser.close();
  server.close();
  house.close();
  console.log(`screenshots (${shots.length}): ${out}`);
  if (problems.length) {
    console.error(
      `\n${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    );
    process.exit(1);
  }
  console.log(
    'no horizontal overflow, no console errors, no identifying headers on ballot box requests',
  );
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
