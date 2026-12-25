// 화면 점검: 프로덕션 빌드를 띄우고, gpyo-api 와 gpyo-box 를 흉내 낸 응답으로 주요 화면을 찍는다.
//
//   node scripts/render-check.cjs [결과 폴더]        (기본: .render-check)
//   node scripts/render-check.cjs --no-build [폴더]  (이미 만든 dist 를 그대로 쓴다)
//   RENDER_CHECK_PORT=4191 node scripts/render-check.cjs  (기본 포트 4179 를 다른 데서 쓰고 있을 때)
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
const { lifecycleScenario } = require('./render-check-lifecycle.cjs');
const { personalApi, personalScenario } = require('./render-check-personal.cjs');
const { rosterBackend, rosterScenario } = require('./render-check-roster.cjs');
const { visibilityGate, visibilityScenario } = require('./render-check-visibility.cjs');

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
      // 선거의 공개 범위 (gpyo-api 의 Election.visibility). 따로 주지 않으면 누구나 본다
      visibility: 'PUBLIC',
      electorate: 312,
      votedBase: 0,
      // 선택지 순서대로 붙인 참고 자료 (gpyo-api 의 Option.detail.materials)
      materials: [],
      ballotType: 'SECRET',
      contestType: 'SINGLE',
      winRule: null,
      rules,
      // 행위별 승인자 수. 비어 있으면 모두 혼자 처리한다
      approvalRules: {},
      extensions: [],
      endedAt: null,
      endedReason: null,
      // 개표 기준 충족을 확인한 시각. 없으면 투표함이 부분 복호화를 받지 않는다
      tallyReleasedAt: null,
      // 개표 기준 미달인데 강제로 개표하기로 한 시각과 이유
      forcedTally: null,
      // 선거인 명부 스냅숏이 있는지. 초안은 확정할 때 만든다
      snapshot: status !== 'DRAFT',
      electorateEmpty: false,
      // 기명투표: 로그인한 사람이 낸 표와, 미리 들어 있는 득표와 사람별 선택
      openBallots: new Map(),
      openCounts: options.map(() => 0),
      openRows: [],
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
      : C.genesisOf(e.election);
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
  // 선거인과 관리자에게만 공개한 선거. 선거 목록의 다른 장면을 건드리지 않게 목록에는 넣지 않는다.
  await make('e-club', '사진 동아리 회장 선거', 'OPEN', iso(-3), iso(9), ['한빛', '기권'], {
    visibility: 'ELECTORATE',
    turnoutVisibility: 'PUBLIC',
    electorate: 42,
    votedBase: 17,
    unlisted: true,
  });
  // 단체 없이 만든 투표: 초안과 투표 중인 것. 선거 목록의 다른 장면을 건드리지 않게 목록에는 넣지 않는다.
  const personal = {
    personal: true,
    unlisted: true,
    electorateMode: 'OPEN',
    electorate: 1320,
    electorateNote: '2026년 1학기 재학생 수',
    turnoutVisibility: 'PUBLIC',
  };
  await make('e-mine-draft', '축제 이름 정하기', 'DRAFT', iso(20), iso(32), ['한마당', '어울림'], {
    ...personal,
    trusteeUsers: [],
  });
  await make('e-mine', '축제 마스코트 정하기', 'OPEN', iso(-3), iso(9), ['두루미', '수달'], {
    ...personal,
    ballotType: 'OPEN',
    votedBase: 87,
    openCounts: [50, 37],
  });
  // 로그인한 사용자에게만 공개한 선거
  await make('e-members', '학과 학생회 임원 선거', 'OPEN', iso(-3), iso(9), ['한솔', '기권'], {
    visibility: 'MEMBERS',
    turnoutVisibility: 'PUBLIC',
    electorate: 64,
    votedBase: 21,
    unlisted: true,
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

  // 개표 기준 없이 마일스톤만 둔 선거: 눈금과 남은 사람 수가 나오고 개표는 막지 않는다
  await make('e-mile', '학생회칙 개정 총투표', 'OPEN', iso(-6), iso(18), ['찬성', '반대'], {
    turnoutVisibility: 'PUBLIC',
    electorate: 148,
    votedBase: 61,
    contestType: 'YES_NO',
    rules: {
      ...rules,
      quorum: { enabled: false, turnoutPct: 0 },
      milestones: [
        { percent: 25 },
        { percent: 50, label: '목표' },
        { percent: 66.7, label: '총투표 성립' },
      ],
    },
  });
  // 위원이 모두 공개키를 낸 초안. 위원을 다시 지정하고 파기하는 데 쓴다.
  const scrap = await make(
    'e-scrap',
    '봄 축제 예산안 투표',
    'DRAFT',
    iso(60),
    iso(72),
    ['찬성', '반대'],
    {
      contestType: 'YES_NO',
      electorate: 274,
    },
  );
  const restoreScrap = () => {
    scrap.trusteeUsers = ['u2', 'u3'];
    scrap.keys = new Set([0, 1]);
    elections.set(scrap.id, scrap);
  };
  restoreScrap();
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

  // 기명투표: 표를 암호화하지 않고 서버가 이름과 함께 기록한다. 투표함도 개표 위원도 없다.
  const motion = { kind: 'MAJORITY_VALID', subject: 'MOTION' };
  await make(
    'e-open',
    '학생회칙 개정안 기명투표',
    'OPEN',
    iso(-5),
    iso(19),
    ['찬성', '반대', '기권'],
    {
      ballotType: 'OPEN',
      contestType: 'YES_NO',
      winRule: motion,
      question: '학생회칙 개정안에 찬성하시나요?',
      electorate: 48,
      votedBase: 17,
      turnoutVisibility: 'NONE',
      openCounts: [11, 4, 2],
    },
  );
  await make(
    'e-open-done',
    '동아리연합회 회칙 개정 기명투표',
    'TALLIED',
    iso(-60),
    iso(-36),
    ['찬성', '반대', '기권'],
    {
      ballotType: 'OPEN',
      contestType: 'YES_NO',
      winRule: motion,
      electorate: 12,
      votedBase: 9,
      turnoutVisibility: 'NONE',
      eligible: false,
      openCounts: [6, 2, 1],
      openRows: [
        ['20245011', '강산들', 0],
        ['20235012', '남궁하늘바다', 0],
        ['20255013', '도하람', 1],
        ['20245014', '모은결', 0],
        ['20225015', '선우진', 2],
        ['20245016', '윤새봄', 0],
        ['20235017', '이과기', 1],
        ['20255018', '정첨단', 0],
        ['20245019', '최광주', 0],
      ].map(([studentId, name, choice]) => ({
        studentId,
        name,
        category: null,
        choices: [choice],
        excluded: studentId === '20225015',
      })),
    },
  );
  // 명부 없는 선거: 로그인한 사람은 누구나 참여했고, 분모는 관리자가 적은 전체 학생 수다.
  // 개표까지 끝났고, 공표하기 전에 참여자를 살펴 무효로 처리한다.
  await make(
    'e-petition',
    '학생회칙 전부개정안 학생 총투표',
    'TALLIED',
    iso(-80),
    iso(-8),
    ['찬성', '반대', '기권'],
    {
      ballotType: 'OPEN',
      contestType: 'YES_NO',
      winRule: motion,
      question: '학생회칙 전부개정안에 찬성하시나요?',
      electorateMode: 'OPEN',
      electorate: 1820,
      electorateNote: '2027년 1학기 학사 통계의 재학생 수',
      votedBase: 1230,
      turnoutVisibility: 'NONE',
      openCounts: [620, 580, 30],
    },
  );
  // 개표 기준에 못 미친 선거: 한 번 연장했고 아직 투표 중인 것, 마감하고 기준에 못 미친 것
  const shortRules = {
    ...rules,
    quorum: { enabled: true, turnoutPct: 50 },
    extension: { enabled: true, max: 2 },
  };
  await make('e-ext', '제16대 S하우스장 선거', 'OPEN', iso(-28), iso(6), ['문새벽', '기권'], {
    electorate: 300,
    votedBase: 96,
    rules: shortRules,
    category: 'S',
    // 연장과 참여 현황 열람은 다른 관리자 한 명이 더 승인해야 한다
    approvalRules: { countProposer: true, EXTEND: 2, EXPORT_VOTER_LIST: 2 },
    extensions: [
      {
        round: 1,
        previousClosesAt: iso(-4),
        closesAt: iso(6),
        reason: '투표율이 개표 기준 50%에 못 미쳐서 선거 시행세칙에 따라 연장해요.',
        decidedAt: iso(-5),
      },
    ],
  });
  await make('e-low', '제16대 M하우스장 선거', 'CLOSED', iso(-40), iso(-2), ['차오름', '기권'], {
    electorate: 280,
    votedBase: 101,
    eligible: false,
    rules: shortRules,
    approvalRules: { countProposer: true, CLOSE_UNOPENED: 2 },
  });
  await make('e-cancel', '학생회 임시 총투표', 'CANCELLED', iso(-80), iso(-50), ['찬성', '반대'], {
    contestType: 'YES_NO',
    electorate: 1283,
    turnoutVisibility: 'NONE',
    endedAt: iso(-70),
    endedReason: '안건을 올린 쪽에서 발의를 거둬서 총투표를 열지 않기로 했어요.',
  });
  // 투표 시작 전이고 명부를 고칠 수 있는 선거, 여러 사람이 승인해야 조기 종료할 수 있는 선거
  elections.get('e-wing').electorate = 64;
  g.category = 'G';
  g.approvalRules = { countProposer: true, EARLY_CLOSE: 2 };
  // 개표 기준과 마일스톤을 함께 둔 선거: 기준 눈금과 마일스톤 눈금이 따로 보인다
  g.rules = { ...g.rules, milestones: [{ percent: 50, label: '목표' }] };

  const materialsOf = (e, i) => e.materials[i] ?? [];
  const rankedSettings = (c) => ({
    depth: c.depth,
    allowBlank: c.allowBlank,
    denominator: c.denominator,
    tieBreak: c.tieBreak,
  });
  const voted = (e) => e.votedBase + e.issued.size + e.openBallots.size;
  // 명부 없는 선거의 참여자. 무효로 처리해도 표는 그대로이고 유효 참여 수에서만 빠진다.
  const participantsOf = (e) => {
    e.participants ??= Array.from({ length: e.votedBase }, (_, i) => ({
      id: `${e.id}-p${i}`,
      studentId: String(20225001 + i * 7),
      name:
        ['강', '남', '도', '모', '선', '윤', '정'][i % 7] + ['하람', '은결', '새봄', '한별'][i % 4],
      invalid: false,
      invalidReason: null,
      invalidAt: null,
    }));
    return e.participants;
  };
  const invalidOf = (e) =>
    e.electorateMode === 'OPEN' ? participantsOf(e).filter((x) => x.invalid).length : 0;
  const openFields = (e) =>
    e.electorateMode === 'OPEN'
      ? {
          electorateMode: 'OPEN',
          electorateTotal: e.electorate,
          electorateNote: e.electorateNote ?? null,
        }
      : { electorateMode: 'ROSTER' };
  // 선거를 연 단체. 대부분 확인된 단체이고, 하나는 확인 전이다.
  // 단체 없이 만든 투표에는 만든 사람의 이름이 온다.
  const orgOf = (e) =>
    e.personal
      ? { name: SESSION.user.name, verified: false, personal: true }
      : e.id === 'e-wing'
        ? { name: 'WING', verified: false, personal: false }
        : { name: '하우스연합회', verified: true, personal: false };
  const summary = (e) => ({
    id: e.id,
    title: e.title,
    org: orgOf(e),
    status: e.status,
    opensAt: e.opensAt,
    closesAt: e.closesAt,
    eligible: e.eligible,
    // 기명투표면 표를 낸 시각이다
    tokenIssuedAt:
      e.issued.has(SESSION.token) || e.openBallots.has(SESSION.user.id) ? NOW.toISOString() : null,
    ballotType: e.ballotType,
    electorateMode: e.electorateMode ?? 'ROSTER',
    trustee: e.trusteeIndex !== null,
    canManage: e.canManage,
  });
  // gpyo-api 의 milestoneProgress 와 같은 셈법
  const milestonesOf = (e) =>
    (e.rules.milestones ?? []).map((m) => {
      const tenths = Math.round(m.percent * 10);
      return {
        ...m,
        reached: voted(e) * 1000 >= tenths * e.electorate,
        ...(e.electorate >= 30
          ? { remaining: Math.max(0, Math.ceil((tenths * e.electorate) / 1000) - voted(e)) }
          : {}),
      };
    });
  const turnout = (e) => {
    const pct = Math.round((voted(e) / e.electorate) * 1000) / 10;
    const quorum = e.rules.quorum?.enabled ? e.rules.quorum.turnoutPct : null;
    return {
      ...(e.electorate >= 30 ? { electorate: e.electorate, voted: voted(e) } : {}),
      pct,
      quorumPct: quorum,
      quorumMet: quorum === null ? null : pct >= quorum,
      ...(milestonesOf(e).length ? { milestones: milestonesOf(e) } : {}),
      status: e.status,
      closesAt: e.closesAt,
      visibility: e.visibility,
      turnoutVisibility: e.turnoutVisibility,
      ...(e.extensions.length ? { extensions: e.extensions.length } : {}),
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
  // ── 문턱 방식(실험 기능): 개표 위원 3명 중 2명 ──
  // 로그인한 사람이 아닌 위원은 이 가짜 서버가 대신 움직인다(act). 그 위원들의 비밀도 여기서 쥐고 있다.
  // 기록은 gpyo-api 처럼 dkgAccept 로만 받는다.
  const nodeCrypto = require('node:crypto');
  const secretKeyId = (secret) =>
    nodeCrypto
      .createHash('sha256')
      .update(Buffer.concat([Buffer.from('gpyo-trustee-secret/v1|'), Buffer.from(secret, 'hex')]))
      .digest('hex');
  const thresholdOf = (e) => (e.threshold && e.ballotType !== 'OPEN' ? e.threshold : null);
  let ceremonies = 0;
  const startCeremony = (e) => {
    const th = e.threshold;
    th.keygen = C.dkgNew(th.t, 3, `c-${String(++ceremonies).padStart(4, '0')}`);
    th.startedAt = NOW.toISOString();
    th.keyId = null;
    e.keys = new Set();
  };
  const stageOf = (e) => C.dkgStatus(e.id, e.threshold.keygen);
  /** 받는 위원 한 명에게만 틀린 조각을 넣은 분배 기록. 서명과 인증값은 모두 맞아서 받는 위원만 알아챈다 (PROTOCOL.md 9절의 유도식) */
  function dealWithBadShare(id, kg, i, to, secret, honest) {
    const S = C.scheme(C.ristretto);
    const G = C.ristretto;
    const te = new TextEncoder();
    const hexS = (x) => x.toString(16).padStart(64, '0');
    const sha = (t) => nodeCrypto.createHash('sha256').update(t, 'utf8').digest('hex');
    const u32 = (n) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]);
    const derive = (label, ctx) => {
      const h = nodeCrypto.createHash('sha512');
      for (const part of [
        te.encode('gpyo/v1/ristretto255'),
        te.encode(label),
        te.encode(ctx),
        unhex(secret),
      ])
        h.update(u32(part.length)).update(part);
      return BigInt('0x' + h.digest('hex')) % G.q;
    };
    const kctx = `gpyo/dkg|${id}|${kg.t}|${kg.n}|${kg.ceremony}`;
    const r1 = sha(`${kctx}|keys|${kg.keys.map((k) => `${k.e}:${k.sig.c}:${k.sig.z}`).join('|')}`);
    const bodyOf = (d) =>
      sha(
        `${d.commitments.join(',')}|${d.pok.c}|${d.pok.z}|${d.shares.map((x) => x ?? '').join(',')}`,
      );
    const commKey = derive('secret/dkg-key', kctx);
    const coefficients = Array.from({ length: kg.t }, (_, k) =>
      derive('secret/dkg-coef', `${kctx}|${r1}|${k}`),
    );
    const good = S.polyEval(coefficients, BigInt(to + 1));
    const shared = G.exp(G.dec(unhex(kg.keys[to].e)), commKey);
    const okm = new Uint8Array(
      nodeCrypto.hkdfSync(
        'sha256',
        G.enc(shared),
        new Uint8Array(0),
        te.encode(`${kctx}|${r1}|share|${i}|${to}`),
        64,
      ),
    );
    const ct = unhex(hexS((good + 1n) % G.q)).map((b, x) => b ^ okm[x]);
    const sealed =
      hex(ct) + nodeCrypto.createHmac('sha256', okm.subarray(32)).update(ct).digest('hex');
    const deal = { ...honest, shares: honest.shares.map((x, j) => (j === to ? sealed : x)) };
    const ctx = `${kctx}|${r1}|deal|${i}|${bodyOf(deal)}`;
    const proof = S.proveKnow(
      'dkg-deal',
      te.encode(ctx),
      commKey,
      derive('secret/nonce/dkg-deal', ctx),
    );
    return { ...deal, sig: { c: hexS(proof.c), z: hexS(proof.z) } };
  }
  /** 다른 위원들이 각자 화면을 연 것처럼 차례의 기록을 올린다. who 를 주면 그 위원들만 움직인다 */
  function act(e, who) {
    const th = e.threshold;
    for (let again = true; again;) {
      again = false;
      for (const i of who ?? [0, 1, 2].filter((x) => x !== e.trusteeIndex)) {
        // 틀린 조각을 보낸 위원은 그 뒤로 움직이지 않는다(제 기록이 제 비밀과 맞지 않아 더 갈 수 없다)
        if (th.badDeal?.from === i && th.keygen.deals[i]) continue;
        const step = C.dkgStep(e.id, th.keygen, i, th.secrets[i]);
        if (!['key', 'deal', 'confirm'].includes(step.action)) continue;
        const record =
          step.action === 'deal' && th.badDeal?.from === i
            ? dealWithBadShare(e.id, th.keygen, i, th.badDeal.to, th.secrets[i], step.record)
            : step.record;
        th.keygen = C.dkgAccept(e.id, th.keygen, { kind: step.action, trustee: i, record });
        again = true;
      }
    }
    if (stageOf(e).stage === 'complete') e.keys = new Set([0, 1, 2]);
  }
  const thresholdKey = (e) =>
    stageOf(e).stage === 'complete'
      ? C.electionPublicKey({ ...e.election, trustees: undefined, keygen: e.threshold.keygen })
      : null;
  const closingOf = (e) => {
    if (!['CLOSED', 'TALLIED', 'PUBLISHED'].includes(e.status)) return null;
    // 점검에서 서버가 게시판과 다른 끝 값을 알려 주는 경우를 만들 때 쓴다
    if (e.closingOverride) return { ...e.closingOverride, recordedAt: e.closesAt };
    const { entries, head } = C.boardHead(e.board);
    return { entries, head, recordedAt: e.closesAt };
  };
  /** 선거 안내와 관리 화면에 덧붙는 값 */
  const keyModeOf = (e) =>
    e.ballotType === 'OPEN'
      ? null
      : thresholdOf(e)
        ? { mode: 'THRESHOLD', threshold: e.threshold.t, trustees: 3 }
        : { mode: 'ALL', threshold: null, trustees: 3 };
  const keygenSummary = (e) => {
    const kg = e.threshold.keygen;
    const st = stageOf(e);
    return {
      ceremony: kg.ceremony,
      stage: st.stage,
      waiting: st.waiting,
      verdicts: st.verdicts,
      submitted: {
        keys: kg.keys.map((x) => x !== null),
        deals: kg.deals.map((x) => x !== null),
        confirms: kg.confirms.map((x) => x !== null),
      },
      startedAt: e.threshold.startedAt,
    };
  };
  const keygenView = (e) => {
    const st = stageOf(e);
    return {
      id: e.id,
      status: e.status,
      mode: 'THRESHOLD',
      threshold: e.threshold.t,
      me: e.trusteeIndex,
      trustees: trusteeNames.map((name, index) => ({ index, name })),
      keygen: e.threshold.keygen,
      stage: st.stage,
      waiting: st.waiting,
      verdicts: st.verdicts,
      publicKey: thresholdKey(e),
      startedAt: e.threshold.startedAt,
    };
  };
  function keygenApi(method, path, body) {
    const r = path.match(/^\/elections\/([^/]+)\/keygen(\/restart)?$/);
    if (!r) return null;
    const e = elections.get(r[1]);
    if (!e || !thresholdOf(e)) return notFound;
    if (r[2] && method === 'POST') {
      startCeremony(e);
      return [200, keygenView(e)];
    }
    if (!r[2] && method === 'GET') return [200, keygenView(e)];
    if (!r[2] && method === 'POST') {
      const th = e.threshold;
      if (e.status !== 'DRAFT')
        return [409, { code: 'ELECTION_NOT_DRAFT', message: '확정한 선거입니다.' }];
      if (body.ceremony !== th.keygen.ceremony)
        return [409, { code: 'KEYGEN_RESTARTED', message: '키 절차가 다시 시작되었습니다.' }];
      try {
        th.keygen = C.dkgAccept(
          e.id,
          th.keygen,
          body.kind === 'complaint'
            ? { kind: 'complaint', record: body.record }
            : { kind: body.kind, trustee: e.trusteeIndex, record: body.record },
        );
      } catch (err) {
        return [400, { code: 'KEYGEN_REJECTED', message: String(err.message ?? err) }];
      }
      th.posts.push(JSON.stringify(body));
      if (body.kind === 'key') {
        th.keyId = body.keyId;
        vault.rows = vault.rows.filter((x) => x.electionId !== e.id || x.h === body.keyId);
      }
      e.keys = new Set(
        [0, 1, 2].filter((i) => th.keygen.confirms[i] !== null || stageOf(e).stage === 'complete'),
      );
      return [200, keygenView(e)];
    }
    return notFound;
  }
  /** 문턱 방식의 선거를 만든다. 초안이 아니면 키 절차를 끝내고 선거 정의에 넣는다 */
  async function makeThreshold(id, title, status, opensAt, closesAt, options, extra = {}) {
    const e = await make(id, title, status, opensAt, closesAt, options, {
      keys: new Set(),
      ...extra,
      threshold: {
        t: 2,
        secrets: [0, 1, 2].map(() => C.dkgNewSecret()),
        keygen: null,
        keyId: null,
        posts: [],
        badDeal: extra.badDeal ?? null,
      },
    });
    startCeremony(e);
    if (status !== 'DRAFT') {
      act(e, [0, 1, 2]);
      const { trustees: _dropped, ...rest } = e.election;
      e.election = { ...rest, keygen: e.threshold.keygen };
      e.board.election = e.election;
      e.threshold.keyId = secretKeyId(e.threshold.secrets[e.trusteeIndex]);
    }
    return e;
  }
  // 초안: 키 절차를 막 시작했다. 1번 위원만 키를 냈다
  const thDraft = await makeThreshold(
    'e-th1',
    '제9대 문화행사위원장 선거',
    'DRAFT',
    iso(20),
    iso(32),
    ['문하루', '기권'],
    { trusteeIndex: 1, electorate: 420 },
  );
  act(thDraft, [0]);
  // 초안: 1번 위원이 나(2번 위원)에게 틀린 조각을 보낸다
  const thBad = await makeThreshold(
    'e-th2',
    '제9대 체육행사위원장 선거',
    'DRAFT',
    iso(44),
    iso(56),
    ['강바람', '기권'],
    { trusteeIndex: 1, electorate: 420, badDeal: { from: 0, to: 1 } },
  );
  // 마감: 위원 3명 중 2명이 내면 개표한다. 1번 위원이 이미 냈다
  const thClosed = await makeThreshold(
    'e-th3',
    '제8대 문화행사위원장 선거',
    'CLOSED',
    iso(-30),
    iso(-18),
    ['문하루', '오새벽', '기권'],
    { trusteeIndex: 2, electorate: 12, votedBase: 7, tallyReleasedAt: iso(-17) },
  );
  for (const choice of [0, 0, 1, 0, 2, 1, 0]) castAs(thClosed, choice);
  thClosed.threshold.partials = new Map([
    [
      0,
      C.trusteeDecrypt(
        thClosed.board,
        0,
        thClosed.threshold.secrets[0],
        C.boardHead(thClosed.board),
      ),
    ],
  ]);
  thClosed.decrypted = new Set([0]);

  // ── 개표 위원의 키 보관소 (gpyo-api 와 같은 규칙) ──
  // 서버는 암호문과 잠금 수단의 공개 정보만 받는다. 여기서도 열어 보지 못한다.
  const vault = { passkey: null, phrase: null, rows: [], puts: [], bodies: [] };
  const vaultGens = () => ({
    passkeyGen: vault.passkey ? vault.passkey.gen : 0,
    phraseGen: vault.phrase ? vault.phrase.gen : 0,
  });
  const registeredKey = (e) =>
    thresholdOf(e)
      ? e.threshold.keyId
      : e.trusteeIndex !== null && e.keys.has(e.trusteeIndex)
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
    // 단체 없이 투표를 만든 적이 있는지 (GET /me 의 personalSpace)
    personalSpace: false,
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
    access.personalSpace = false;
    access.electionPerms = null;
    access.chainOk = true;
    access.audit.length = auditLength;
  };

  const roster = rosterBackend({ group, iso, record });
  const house = houseBackend({ group, versions, now: NOW });

  // ── 선거 진행, 다자 승인, 선거인 명부, 참여 현황, 기명투표 (gpyo-api 의 src/actions, src/elections) ──
  // 단체 관리자가 선거에서 갖는 권한. access.electionPerms 를 채우면 그 권한으로 바꿔 끼운다.
  const ORG_ADMIN_PERMS = [
    'election.edit',
    'election.freeze',
    'election.close',
    'election.extend',
    'election.cancel',
    'electorate.view',
    'electorate.participation',
    'eligibility.review',
    'tally.run',
    'result.publish',
    'turnout.view_aggregate',
    'result.view_ballots',
    'audit.view',
    'grant.manage',
  ];
  const permsOf = () => access.electionPerms ?? ORG_ADMIN_PERMS;
  const forbidden = [403, { code: 'FORBIDDEN', message: '이 작업을 할 권한이 없습니다.' }];
  const quorumOf = (e) => (e.rules.quorum?.enabled ? e.rules.quorum.turnoutPct : null);
  const pctOf = (e) =>
    e.electorate ? Math.round(((voted(e) - invalidOf(e)) / e.electorate) * 1000) / 10 : 0;
  const quorumMetOf = (e) => (quorumOf(e) === null ? null : pctOf(e) >= quorumOf(e));
  /** 문항의 유형. 순위 선택 선거는 문항마다 적어 두고(types), 나머지는 선거에 하나다 */
  const typeOf = (e, k) => e.types?.[k] ?? e.contestType;
  const contestsOf = (e) =>
    e.election.contests.map((c, k) => ({
      title: c.title,
      type: typeOf(e, k),
      ...(c.type === 'ranked' ? { ranked: rankedSettings(c) } : {}),
      options: c.options.map((label, i) => ({
        label,
        number: label === '기권' ? null : i + 1,
        materials: materialsOf(e, i),
      })),
    }));
  /** gpyo-api 의 outcome.ts 와 같은 판정 (최다 득표와 유효 투표 과반만) */
  const decide = (e, row) => {
    const options = e.election.contests[0].options;
    const candidates = options.flatMap((o, i) => (o === '기권' ? [] : [i]));
    const cast = row.reduce((a, b) => a + b, 0);
    const abstain = cast - candidates.reduce((a, i) => a + row[i], 0);
    const valid = cast - abstain;
    const yesNo = e.contestType === 'YES_NO';
    const rule = e.winRule?.kind ?? (yesNo ? 'MAJORITY_VALID' : 'PLURALITY');
    const denominator = rule === 'PLURALITY' ? null : valid;
    const needed = denominator === null ? null : Math.floor(denominator / 2) + 1;
    const base = {
      rule,
      subject: e.winRule?.subject ?? 'MOTION',
      cast,
      valid,
      abstain,
      denominator,
      needed,
    };
    const top = Math.max(0, ...candidates.map((i) => row[i]));
    const leading = top > 0 ? candidates.filter((i) => row[i] === top) : [];
    if (yesNo) {
      const passed = needed !== null && row[0] >= needed;
      return {
        ...base,
        result: cast === 0 ? 'NO_VOTES' : passed ? 'PASSED' : 'REJECTED',
        winner: passed ? 0 : null,
        leading,
        votes: row[0],
      };
    }
    if (leading.length !== 1)
      return {
        ...base,
        result: leading.length ? 'TIE' : 'NO_VOTES',
        winner: null,
        leading,
        votes: top,
      };
    if (needed !== null && top < needed)
      return { ...base, result: 'NO_MAJORITY', winner: null, leading, votes: top };
    return { ...base, result: 'ELECTED', winner: leading[0], leading, votes: top };
  };
  const countsOf = (e) => {
    if (e.ballotType !== 'OPEN') return e.board.tally?.counts ?? null;
    const row = [...e.openCounts];
    for (const choices of e.openBallots.values()) row[choices[0]] += 1;
    return [row];
  };
  /** gpyo-api 의 rankedDecision 과 같은 요약: 탈락·이양 결과를 다른 문항과 같은 모양의 판정으로 줄인다 */
  const rankedDecide = (c) => {
    const r = c.ranked;
    const last = r.rounds[r.rounds.length - 1];
    const denominator = last ? last.denominator : null;
    const top = last ? Math.max(0, ...last.tallies.map((t) => t ?? 0)) : 0;
    const elected = r.status === 'elected' && r.winner !== null;
    return {
      rule: 'RANKED',
      subject: 'CANDIDATE',
      cast: c.total,
      valid: r.valid,
      abstain: r.blank,
      denominator,
      needed: denominator === null ? null : Math.floor(denominator / 2) + 1,
      leading: elected ? [r.winner] : r.tied,
      result:
        r.valid === 0
          ? 'NO_VOTES'
          : elected
            ? 'ELECTED'
            : r.status === 'tie'
              ? 'TIE'
              : 'NO_MAJORITY',
      winner: elected ? r.winner : null,
      votes: elected ? last.tallies[r.winner] : top,
    };
  };
  const outcomeOf = (e, counts) => {
    const contests =
      e.ballotType === 'OPEN'
        ? counts.map((row, k) => {
            const sorted = [...row].sort((a, b) => b - a);
            const leading = row.flatMap((c, i) => (c === sorted[0] ? [i] : []));
            return {
              title: e.election.contests[k].title,
              total: row.reduce((a, b) => a + b, 0),
              leading,
              tie: leading.length > 1,
              margin: sorted[0] - (sorted[1] ?? 0),
            };
          })
        : outcomeContests(e);
    return {
      turnoutPct: pctOf(e),
      quorum: { quorumPct: quorumOf(e), quorumMet: quorumMetOf(e) },
      contests,
      decisions: counts.map((row, k) =>
        contests[k].type === 'ranked' ? rankedDecide(contests[k]) : decide(e, row),
      ),
    };
  };
  const resultOf = (e) => {
    const counts = countsOf(e);
    const open = e.ballotType === 'OPEN';
    const ballots = open ? counts[0].reduce((a, b) => a + b, 0) : e.board.entries.length;
    return {
      status: e.status,
      ballotType: e.ballotType,
      counts,
      outcome: outcomeOf(e, counts),
      electorate: e.electorate,
      issued: open ? ballots : e.issued.size,
      ballots,
      boardHeadHash: open ? null : e.board.entries[ballots - 1].chainHash,
      publishedAt: e.status === 'PUBLISHED' ? (e.publishedAt ?? iso(-970)) : null,
      forcedTally: e.forcedTally,
      extensions: e.extensions,
      endedAt: e.endedAt,
      endedReason: e.endedReason,
    };
  };

  // 선거인 명부: 선거인 수만큼 줄을 만들어 둔다. 첫 줄은 로그인한 사람이다.
  const syllables = ['가', '나', '다', '라', '마', '바', '사', '아', '자', '차', '카', '타', '파'];
  const rosterOf = (e) => {
    e.rosterSize ??= e.electorate;
    e.roster ??= Array.from({ length: e.rosterSize }, (_, i) => ({
      id: `${e.id}-m${i}`,
      studentId: String(20245001 + i),
      name:
        i === 0
          ? SESSION.user.name
          : syllables[i % 13] + syllables[(i * 3 + 1) % 13] + syllables[(i * 5 + 2) % 13],
      category: e.category ?? null,
      source: i % 41 === 40 ? 'APPROVAL' : 'UPLOAD',
      excluded: false,
    }));
    return e.roster;
  };
  const voterRow = ({ studentId, name, category }) => ({ studentId, name, category });
  const matches = (row, q) => !q || row.studentId.includes(q) || row.name.includes(q);
  const pageOf = (query) => ({
    offset: Number(query.get('offset')) || 0,
    limit: Number(query.get('limit')) || 50,
  });
  /** 그 줄의 사람이 투표권을 받았는지(기명투표면 표를 냈는지). 앞에서부터 voted 명이 참여한 것으로 친다. */
  const doneAt = (e, i) =>
    i === 0 ? e.issued.has(SESSION.token) || e.openBallots.has(SESSION.user.id) : i <= e.votedBase;

  // 다자 승인: 행위별 승인자 수에서 발의자 말고 더 필요한 수 (gpyo-api 의 approvalsBeyondProposer)
  const needOf = (e, kind) => {
    // 초안에서 승인이 필요한 일은 확정뿐이다
    if (e.status === 'DRAFT' && kind !== 'FREEZE') return 0;
    const n =
      e.approvalRules[kind] ??
      (kind === 'FORCE_TALLY' ? e.approvalRules.CLOSE_UNOPENED : undefined) ??
      1;
    return e.approvalRules.countProposer ? Math.max(0, n - 1) : n === 1 ? 0 : n;
  };
  const actions = [];
  const propose = (e, kind, proposerId, reason, extra = {}) => {
    const action = {
      id: `act${actions.length + 1}`,
      electionId: e.id,
      kind,
      status: 'PENDING',
      reason,
      closesAt: null,
      change: null,
      proposerId,
      requiredApprovals: needOf(e, kind),
      approvals: [],
      createdAt: iso(-1, -20),
      expiresAt: iso(70, 40),
      executedAt: null,
      ...extra,
    };
    actions.push(action);
    return action;
  };
  const actionDto = (a) => {
    const e = elections.get(a.electionId);
    return {
      ...a,
      electionTitle: e.title,
      proposerName: people[a.proposerId].name,
      approvalCount: a.approvals.filter((x) => x.approve).length,
      mine: a.proposerId === SESSION.user.id,
      canDecide:
        a.status === 'PENDING' &&
        a.proposerId !== SESSION.user.id &&
        !a.approvals.some((x) => x.approverId === SESSION.user.id),
    };
  };
  const listed = (rows) =>
    [
      ...rows.filter((a) => a.status === 'PENDING'),
      ...rows.filter((a) => a.status !== 'PENDING'),
    ].map(actionDto);
  const changeElectorate = (e, change) => {
    const roster = rosterOf(e);
    if (change.op === 'ADD')
      roster.push({
        id: `${e.id}-m${roster.length}-added`,
        studentId: change.studentId,
        name: change.name,
        category: change.category,
        source: 'MANUAL',
        excluded: false,
      });
    const row = roster.find((x) => x.id === change.entryId);
    if (change.op === 'UPDATE')
      Object.assign(row, { name: change.name, category: change.category });
    if (change.op === 'REMOVE') roster.splice(roster.indexOf(row), 1);
    if (change.op === 'CLEAR') roster.length = 0;
    if (change.op === 'RETAKE') {
      const kept = roster.filter((x) => x.source === 'APPROVAL');
      e.roster = null;
      e.roster = [...rosterOf(e).filter((x) => x.source !== 'APPROVAL'), ...kept];
    }
    if (change.op === 'EXCLUDE')
      roster.find((x) => x.studentId === change.studentId).excluded = true;
    e.snapshot = true;
    e.electorate = e.roster.filter((x) => !x.excluded).length;
    e.electorateEmpty = e.status !== 'DRAFT' && e.electorate === 0;
  };
  const execute = (e, kind, a) => {
    const end = (status) =>
      Object.assign(e, { status, endedAt: NOW.toISOString(), endedReason: a.reason });
    if (kind === 'EXTEND') {
      e.extensions.push({
        round: e.extensions.length + 1,
        previousClosesAt: e.closesAt,
        closesAt: a.closesAt,
        reason: a.reason,
        decidedAt: NOW.toISOString(),
      });
      Object.assign(e, { closesAt: a.closesAt, status: 'OPEN' });
    }
    if (kind === 'EARLY_CLOSE') Object.assign(e, { status: 'CLOSED', closesAt: NOW.toISOString() });
    if (kind === 'FREEZE') Object.assign(e, { status: 'FROZEN', snapshot: true });
    if (kind === 'FORCE_TALLY')
      Object.assign(e, {
        forcedTally: { decidedAt: NOW.toISOString(), reason: a.reason },
        tallyReleasedAt: NOW.toISOString(),
      });
    if (kind === 'CANCEL') end('CANCELLED');
    if (kind === 'CLOSE_UNOPENED') end('CLOSED_UNOPENED');
    if (kind === 'INVALIDATE') end('INVALIDATED');
    if (kind === 'EXPORT_VOTER_LIST') e.participationAccess = iso(24);
    if (kind === 'ROSTER_CHANGE_AFTER_FREEZE') changeElectorate(e, a.change);
    const audited = {
      FREEZE: 'election.freeze',
      FORCE_TALLY: 'election.tally.force',
      EXTEND: 'election.extend',
      EARLY_CLOSE: 'election.close',
      CANCEL: 'election.cancel',
      CLOSE_UNOPENED: 'election.close_unopened',
      INVALIDATE: 'election.invalidate',
      EXPORT_VOTER_LIST: 'participation.access',
      ROSTER_CHANGE_AFTER_FREEZE: `electorate.${a.change?.op.toLowerCase()}`,
    };
    record(audited[kind], 'ELECTION', e.id, { actionId: a.id ?? null });
  };
  /** 승인이 필요 없으면 바로 실행하고, 필요하면 요청만 남긴다 */
  const run = (e, kind, input) => {
    const electorate = () =>
      kind === 'ROSTER_CHANGE_AFTER_FREEZE' ? { electorate: e.electorate } : {};
    if (needOf(e, kind) === 0) {
      execute(e, kind, input);
      return [
        201,
        {
          id: e.id,
          status: e.status,
          action: null,
          ...(kind === 'EXTEND' ? { closesAt: e.closesAt } : {}),
          ...electorate(),
        },
      ];
    }
    const action = propose(e, kind, SESSION.user.id, input.reason ?? '', {
      closesAt: input.closesAt ?? null,
      change: input.change ?? null,
      createdAt: NOW.toISOString(),
      expiresAt: iso(72),
    });
    return [201, { id: e.id, status: e.status, action: actionDto(action) }];
  };
  const actionPaths = {
    freeze: 'FREEZE',
    'tally/force': 'FORCE_TALLY',
    close: 'EARLY_CLOSE',
    extend: 'EXTEND',
    cancel: 'CANCEL',
    'close-unopened': 'CLOSE_UNOPENED',
    invalidate: 'INVALIDATE',
    'voter-list': 'EXPORT_VOTER_LIST',
  };
  // 초안 고치기로 들어온 본문
  const patched = [];

  function lifecycle(method, path, body, query) {
    const get = method === 'GET';
    const post = method === 'POST';
    const has = (p) => permsOf().includes(p);
    let r;
    if (path === '/pending-actions' && get) return [200, listed(actions)];
    if (!(r = path.match(/^\/elections\/([^/]+)(?:\/(.+))?$/))) return null;
    const e = elections.get(r[1]);
    const sub = r[2] ?? '';
    if (!e) return null;
    if (sub === '' && method === 'PATCH') {
      if (e.status !== 'DRAFT')
        return [409, { code: 'ELECTION_FROZEN', message: '확정한 선거는 고칠 수 없습니다.' }];
      patched.push(body);
      e.title = body.title ?? e.title;
      return [200, { id: e.id, status: e.status }];
    }
    // 공개 범위 바꾸기: 결과를 공표했거나 끝난 선거는 넓히는 것만 된다
    if (sub === 'visibility' && method === 'PUT') {
      if (!has('election.edit')) return forbidden;
      const width = { ELECTORATE: 0, MEMBERS: 1, PUBLIC: 2 };
      const from = e.visibility;
      const settled = ['PUBLISHED', 'CONFIRMED', 'CLOSED_UNOPENED', 'CANCELLED', 'INVALIDATED'];
      if (settled.includes(e.status) && width[body.visibility] < width[from])
        return [
          409,
          {
            code: 'VISIBILITY_NARROW_AFTER_END',
            message: '결과를 공표했거나 끝난 선거는 공개 범위를 좁힐 수 없습니다.',
          },
        ];
      e.visibility = body.visibility;
      if (from !== e.visibility)
        record('election.visibility', 'ELECTION', e.id, {
          from,
          to: e.visibility,
          status: e.status,
        });
      return [200, { id: e.id, visibility: e.visibility, changed: from !== e.visibility }];
    }
    // 초안 파기: 확정한 선거는 지울 수 없다
    if (sub === '' && method === 'DELETE') {
      if (!has('election.cancel')) return forbidden;
      if (e.status !== 'DRAFT')
        return [409, { code: 'ELECTION_NOT_DRAFT', message: '확정한 선거는 파기할 수 없습니다.' }];
      elections.delete(e.id);
      record('election.delete', 'ELECTION', e.id, {
        orgId: 'org1',
        contests: 1,
        options: e.election.contests[0].options.length,
        trustees: 2,
        trusteeKeys: e.keys.size,
      });
      return [200, { id: e.id, deleted: true, trustees: 2, trusteeKeys: e.keys.size }];
    }
    // 위원 다시 지정: 번호가 그대로인 위원의 공개키만 남는다
    if (sub === 'trustees' && method === 'PUT') {
      if (e.status !== 'DRAFT' || !e.trusteeUsers) return notFound;
      const before = e.trusteeUsers;
      const had = (u) => before.some((x, i) => x === u && e.keys.has(i));
      const kept = body.userIds.map((u, i) => before[i] === u && e.keys.has(i));
      const resubmit = body.userIds.filter((u, i) => had(u) && !kept[i]);
      e.trusteeUsers = body.userIds;
      e.keys = new Set(kept.flatMap((k, i) => (k ? [i] : [])));
      return [200, { id: e.id, status: 'DRAFT', resubmit }];
    }
    if (sub === 'eligibility-requests' && get)
      return has('eligibility.review')
        ? [200, requests.inbox.filter((x) => x.electionId === e.id)]
        : forbidden;
    if (sub === 'actions' && get)
      return [200, listed(actions.filter((a) => a.electionId === e.id))];
    if ((r = sub.match(/^actions\/([^/]+)\/(approve|reject|withdraw)$/)) && post) {
      const a = actions.find((x) => x.id === r[1] && x.electionId === e.id);
      if (!a) return notFound;
      if (a.status !== 'PENDING')
        return [409, { code: 'ACTION_NOT_PENDING', message: '이미 끝난 요청입니다.' }];
      if (r[2] === 'withdraw') a.status = 'WITHDRAWN';
      else {
        a.approvals.push({
          approverId: SESSION.user.id,
          approverName: SESSION.user.name,
          approve: r[2] === 'approve',
          note: body.note ?? '',
          at: NOW.toISOString(),
        });
        if (r[2] === 'reject') a.status = 'REJECTED';
        else if (a.approvals.length >= a.requiredApprovals) {
          execute(e, a.kind, a);
          Object.assign(a, { status: 'EXECUTED', executedAt: NOW.toISOString() });
        }
      }
      return [200, { id: e.id, status: e.status, action: actionDto(a) }];
    }
    if (actionPaths[sub] && post) {
      const kind = actionPaths[sub];
      if (kind === 'EXTEND' && quorumMetOf(e) !== false)
        return [409, { code: 'QUORUM_MET', message: '개표 기준을 넘어서 연장할 수 없습니다.' }];
      if (kind === 'FREEZE' && e.status !== 'DRAFT')
        return [409, { code: 'ELECTION_FROZEN', message: '이미 확정한 선거입니다.' }];
      if (kind === 'FORCE_TALLY') {
        if (!body.reason) return [400, { code: 'BAD_REQUEST', message: '이유를 적어 주세요.' }];
        if (e.status !== 'CLOSED')
          return [
            409,
            { code: 'ELECTION_NOT_CLOSED', message: '마감한 선거만 개표할 수 있습니다.' },
          ];
        if (e.forcedTally)
          return [409, { code: 'TALLY_FORCED', message: '이미 강제로 개표하기로 한 선거입니다.' }];
        if (quorumMetOf(e) !== false)
          return [409, { code: 'QUORUM_MET', message: '개표 기준을 넘은 선거입니다.' }];
      }
      return run(e, kind, body);
    }
    if (sub === 'electorate/exclude' && post) {
      const row = rosterOf(e).find((x) => x.studentId === body.studentId);
      if (!row) return [404, { code: 'NOT_ON_ROSTER', message: '선거인 명부에 없는 사람입니다.' }];
      return run(e, 'ROSTER_CHANGE_AFTER_FREEZE', {
        reason: body.reason,
        change: {
          ...voterRow(row),
          op: 'EXCLUDE',
          was: null,
          rosterLabel: null,
          categoryFilter: null,
        },
      });
    }
    if (sub === 'electorate' && get) {
      if (!has('election.edit') && !has('electorate.view')) return forbidden;
      const { offset, limit } = pageOf(query);
      const rows = e.snapshot ? rosterOf(e).filter((x) => matches(x, query.get('q'))) : [];
      const started = !['DRAFT', 'FROZEN'].includes(e.status);
      return [
        200,
        {
          status: e.status,
          snapshot: e.snapshot,
          electorate: e.snapshot ? e.electorate : 0,
          total: rows.length,
          offset,
          limit,
          editable: !started && has('election.edit'),
          lockedReason: started ? 'OPENED' : null,
          requiredApprovals: needOf(e, 'ROSTER_CHANGE_AFTER_FREEZE'),
          groupVersionId: 'gv3',
          categoryFilter: e.category ?? null,
          rosterHash: e.status === 'DRAFT' ? null : 'ab'.repeat(32),
          rows: rows.slice(offset, offset + limit),
        },
      ];
    }
    if (sub === 'electorate' && post) {
      if (!['DRAFT', 'FROZEN'].includes(e.status))
        return [
          409,
          { code: 'ELECTORATE_LOCKED', message: '투표가 시작된 뒤에는 명부를 고칠 수 없습니다.' },
        ];
      if (body.op === 'CLEAR' && body.title !== e.title)
        return [400, { code: 'TITLE_MISMATCH', message: '선거 제목이 맞지 않습니다.' }];
      if (body.op === 'ADD' && rosterOf(e).some((x) => x.studentId === body.studentId))
        return [409, { code: 'ALREADY_ON_ROSTER', message: '이미 명부에 있는 학번입니다.' }];
      const was = rosterOf(e).find((x) => x.id === body.entryId);
      return run(e, 'ROSTER_CHANGE_AFTER_FREEZE', {
        reason: body.reason,
        change: {
          op: body.op,
          entryId: body.entryId,
          studentId: body.studentId ?? was?.studentId ?? null,
          name: body.name ?? was?.name ?? null,
          category: body.category || null,
          was: body.op === 'UPDATE' ? { name: was.name, category: was.category } : null,
          rosterLabel: body.op === 'RETAKE' ? `${group.name} v${group.latestVersion}` : null,
          categoryFilter: null,
        },
      });
    }
    if ((sub === 'participation' && get) || (sub === 'participation/export' && post)) {
      if (!has('electorate.participation')) return forbidden;
      if (e.status === 'OPEN' && e.rules.voterList?.whileOpen === false)
        return [
          409,
          {
            code: 'VOTER_LIST_AFTER_CLOSE',
            message: '투표가 끝난 뒤에만 참여 현황을 볼 수 있는 선거입니다.',
          },
        ];
      if (needOf(e, 'EXPORT_VOTER_LIST') > 0 && !e.participationAccess)
        return [
          403,
          {
            code: 'APPROVAL_REQUIRED',
            message: `다른 관리자 ${needOf(e, 'EXPORT_VOTER_LIST')}명의 승인을 받아야 볼 수 있습니다. 먼저 열람을 요청해 주세요.`,
          },
        ];
      const all = rosterOf(e).map((x, i) => ({
        ...voterRow(x),
        done: doneAt(e, i),
        excluded: x.excluded,
      }));
      const basis = e.ballotType === 'OPEN' ? 'BALLOT_CAST' : 'TOKEN_ISSUED';
      const filter = (get ? query.get('filter') : body.filter) ?? 'all';
      const picked = all.filter((x) => filter === 'all' || x.done === (filter === 'done'));
      if (post) {
        record('participation.export', 'ELECTION', e.id, { filter, count: picked.length });
        return [201, { basis, filter, rows: picked }];
      }
      const { offset, limit } = pageOf(query);
      const rows = picked.filter((x) => matches(x, query.get('q')));
      const done = all.filter((x) => x.done).length;
      record('participation.view', 'ELECTION', e.id, { filter, count: rows.length });
      return [
        200,
        {
          basis,
          counts: { electorate: all.length, done, pending: all.length - done },
          filter,
          total: rows.length,
          offset,
          limit,
          accessUntil: e.participationAccess ?? null,
          rows: rows.slice(offset, offset + limit),
        },
      ];
    }
    // 명부 없는 선거의 참여자 (gpyo-api 의 src/elections/participants.*)
    if (sub.startsWith('participants')) {
      if (e.electorateMode !== 'OPEN')
        return [409, { code: 'NOT_OPEN_ELECTORATE', message: '선거인 명부로 하는 선거입니다.' }];
      const all = participantsOf(e);
      const counts = () => ({
        total: e.electorate,
        participants: all.length,
        invalid: invalidOf(e),
        valid: all.length - invalidOf(e),
      });
      if (sub === 'participants/summary' && get) {
        const c = counts();
        const quorum = quorumOf(e);
        const quorumNeeded = quorum === null ? null : Math.ceil((e.electorate * quorum) / 100);
        const tallied = ['TALLIED', 'PUBLISHED'].includes(e.status);
        const contests = !tallied
          ? null
          : countsOf(e).map((row, k) => {
              const now = decide(e, row);
              const sorted = [...row.slice(0, 2)].sort((a, b) => b - a);
              const margin = sorted[0] - sorted[1];
              // 가장 불리한 가정: 무효 처리한 사람의 표가 모두 지금 결과를 만든 쪽에 있었다
              const side = now.result === 'PASSED' ? 0 : 1;
              const worst = [...row];
              worst[side] = Math.max(0, worst[side] - c.invalid);
              const then = decide(e, worst);
              return {
                title: e.election.contests[k].title,
                margin,
                atRisk: c.invalid > 0 && c.invalid >= margin,
                holds: then.result === now.result && then.winner === now.winner,
                worstCase: {
                  result: then.result,
                  winner: then.winner,
                  votes: then.votes,
                  needed: then.needed,
                },
              };
            });
        return [
          200,
          {
            electorateMode: 'OPEN',
            status: e.status,
            ballotType: e.ballotType,
            total: c.total,
            note: e.electorateNote ?? null,
            participants: c.participants,
            invalid: c.invalid,
            valid: c.valid,
            pct: pctOf(e),
            quorumPct: quorum,
            quorumMet: quorum === null ? null : c.valid >= quorumNeeded,
            quorumNeeded,
            rosterHash: 'cd'.repeat(32),
            participantsHash: 'ef'.repeat(32),
            contests,
            atRisk: contests ? contests.some((x) => x.atRisk) : null,
          },
        ];
      }
      if (!has('electorate.participation')) return forbidden;
      const markBlockedBy =
        e.status === 'PUBLISHED'
          ? 'ALREADY_PUBLISHED'
          : ['CLOSED', 'TALLIED'].includes(e.status)
            ? null
            : 'ELECTION_NOT_CLOSED';
      if (sub === 'participants' && get) {
        const filter = query.get('filter') ?? 'all';
        const { offset, limit } = pageOf(query);
        const rows = all.filter(
          (x) =>
            (filter === 'all' || x.invalid === (filter === 'invalid')) &&
            matches(x, query.get('q')),
        );
        record('participants.view', 'ELECTION', e.id, { filter, count: rows.length });
        return [
          200,
          {
            status: e.status,
            basis: e.ballotType === 'OPEN' ? 'BALLOT_CAST' : 'TOKEN_ISSUED',
            counts: counts(),
            filter,
            total: rows.length,
            offset,
            limit,
            accessUntil: null,
            canMark: markBlockedBy === null && has('eligibility.review'),
            markBlockedBy: markBlockedBy ?? (has('eligibility.review') ? null : 'FORBIDDEN'),
            requiredApprovals: needOf(e, 'ROSTER_CHANGE_AFTER_FREEZE'),
            rows: rows.slice(offset, offset + limit),
          },
        ];
      }
      if (sub === 'participants/compare' && post) {
        // 고른 명단에 없는 참여자: 서른 명에 한 명꼴로 없다고 친다
        const missing = all.filter((_, i) => i % 30 === 7);
        record('participants.compare', 'ELECTION', e.id, {
          groupVersionId: body.groupVersionId,
          missing: missing.length,
        });
        return [
          200,
          {
            groupVersionId: body.groupVersionId,
            rosterLabel: `전체 학부생 v${String(body.groupVersionId).replace('gv', '')}`,
            categoryFilter: null,
            rosterMembers: 1274,
            participants: all.length,
            matched: all.length - missing.length,
            missing: missing.length,
            alreadyInvalid: missing.filter((x) => x.invalid).length,
            truncated: false,
            rows: missing.map(({ id, studentId, name, invalid }) => ({
              id,
              studentId,
              name,
              invalid,
            })),
          },
        ];
      }
      if (sub === 'participants/mark' && post) {
        if (markBlockedBy)
          return [409, { code: markBlockedBy, message: '지금은 바꿀 수 없습니다.' }];
        if (body.invalid && !String(body.reason ?? '').trim())
          return [400, { code: 'REASON_REQUIRED', message: '사유를 적어 주세요.' }];
        const ids = new Set(body.entryIds);
        const targets = all.filter((x) => ids.has(x.id) && x.invalid !== body.invalid);
        for (const x of targets)
          Object.assign(x, {
            invalid: body.invalid,
            invalidReason: body.invalid ? body.reason : null,
            invalidAt: body.invalid ? NOW.toISOString() : null,
          });
        // 감사 기록에는 참여 기록의 id 와 수만 남긴다
        record(
          body.invalid ? 'participants.mark_invalid' : 'participants.mark_valid',
          'ELECTION',
          e.id,
          { entryIds: targets.map((x) => x.id), count: targets.length },
        );
        return [
          201,
          {
            id: e.id,
            status: e.status,
            action: null,
            changed: targets.length,
            ...(({ participants, invalid, valid }) => ({ participants, invalid, valid }))(counts()),
          },
        ];
      }
      return notFound;
    }
    if (sub === 'open-ballot/me' && get) {
      const choices = e.openBallots.get(SESSION.user.id) ?? null;
      return [200, { choices, castAt: choices ? NOW.toISOString() : null }];
    }
    if (sub === 'open-ballot' && post) {
      if (e.ballotType !== 'OPEN' || e.status !== 'OPEN')
        return [409, { code: 'NOT_OPEN', message: '지금은 투표할 수 없습니다.' }];
      if (e.openBallots.has(SESSION.user.id) && !e.rules.revote)
        return [409, { code: 'ALREADY_VOTED', message: '이미 투표했습니다.' }];
      e.openBallots.set(SESSION.user.id, body.choices);
      return [201, { choices: body.choices, castAt: NOW.toISOString() }];
    }
    if (sub === 'open-ballots' && get) {
      if (!has('result.view_ballots')) return forbidden;
      if (!['TALLIED', 'PUBLISHED'].includes(e.status))
        return [409, { code: 'NOT_TALLIED', message: '개표한 뒤에만 볼 수 있습니다.' }];
      record('result.view_ballots', 'ELECTION', e.id, { count: e.openRows.length });
      return [
        200,
        {
          contests: contestsOf(e).map((c) => ({
            title: c.title,
            type: c.type,
            options: c.options.map((o) => ({ label: o.label })),
          })),
          ballots: e.openRows,
        },
      ];
    }
    if (sub === 'tally/release' && post) {
      if (quorumMetOf(e) === false)
        return [
          409,
          { code: 'QUORUM_NOT_MET', message: '투표율이 개표 기준에 못 미쳐 개표할 수 없습니다.' },
        ];
      e.tallyReleasedAt ??= NOW.toISOString();
      return [201, { id: e.id, status: e.status, released: true }];
    }
    if (sub === 'tally' && get) {
      if (!has('tally.run')) return forbidden;
      if (!['TALLIED', 'PUBLISHED'].includes(e.status))
        return [404, { code: 'NOT_FOUND', message: '개표 결과가 없습니다.' }];
      return [200, resultOf(e)];
    }
    if (sub === 'publish' && post) {
      if (e.status !== 'TALLIED')
        return [409, { code: 'NOT_TALLIED', message: '개표한 선거만 공표할 수 있습니다.' }];
      Object.assign(e, { status: 'PUBLISHED', publishedAt: NOW.toISOString() });
      return [201, { id: e.id, status: e.status }];
    }
    if (sub === 'result' && get) {
      const tail = {
        extensions: e.extensions,
        endedAt: e.endedAt,
        endedReason: e.endedReason,
        forcedTally: e.forcedTally,
      };
      const none = { counts: null, boardHeadHash: null, ballots: null, publishedAt: null };
      const head = { status: e.status, ballotType: e.ballotType };
      if (e.status === 'CLOSED_UNOPENED')
        return [
          200,
          {
            ...head,
            ...none,
            electorate: e.electorate,
            issued: voted(e),
            outcome: {
              turnoutPct: pctOf(e),
              quorum: { quorumPct: quorumOf(e), quorumMet: quorumMetOf(e) },
              contests: [],
              decisions: [],
            },
            ...tail,
          },
        ];
      if (e.status === 'CANCELLED' || e.status === 'INVALIDATED')
        return [200, { ...head, ...none, electorate: null, issued: null, outcome: null, ...tail }];
      if (e.status !== 'PUBLISHED') return notFound;
      return [200, resultOf(e)];
    }
    return null;
  }

  // 다른 관리자가 낸 요청: 로그인한 사람이 승인하거나 반려할 수 있다
  propose(
    elections.get('e-ext'),
    'EXTEND',
    'u2',
    '아직 개표 기준 50%에 못 미쳐서 선거 시행세칙에 따라 하루 더 받으려고 해요.',
    { closesAt: iso(30) },
  );
  propose(g, 'EARLY_CLOSE', 'u3', '투표할 사람이 모두 투표한 것으로 보여 일찍 끝내려고 해요.');

  function api(method, path, headers, body, query) {
    const auth = headers.authorization === `Bearer ${SESSION.token}`;
    const m = (re) => path.match(re);
    let r;
    if (path === '/auth/dev-login' && method === 'POST') return [200, SESSION];
    // 선거의 공개 범위는 그 선거의 모든 주소에서 가장 먼저 본다 (gpyo-api 의 AccessGuard 와 같은 순서)
    if ((r = m(/^\/elections\/([^/]+)(?:\/|$)/))) {
      const refused = visibilityGate(elections.get(r[1]), auth);
      if (refused) return refused;
    }
    if ((r = m(/^\/elections\/([^/]+)\/turnout$/))) {
      const e = elections.get(r[1]);
      if (!e || e.turnoutVisibility === 'NONE') return notFound;
      if (e.turnoutVisibility === 'ELECTORATE' && !(auth && e.eligible))
        return [403, { code: 'FORBIDDEN', message: '이 선거의 투표권자만 볼 수 있어요.' }];
      return [200, turnout(e)];
    }
    if (!auth) return [401, { code: 'UNAUTHENTICATED', message: '로그인이 필요해요.' }];
    if (path === '/me')
      return [
        200,
        { user: SESSION.user, grants: access.mine, personalSpace: access.personalSpace },
      ];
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
      const email = query.get('email');
      const found = Object.entries(people).filter(([id, p]) =>
        email ? `${id}@gm.gist.ac.kr` === email : p.studentId === query.get('studentId'),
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
      // 선거 하나에 건 권한은 그 선거의 권한 관리 권한(단체 관리자)이 있어야 본다
      const may =
        type === 'SYSTEM'
          ? isSystemAdmin()
          : type === 'ELECTION'
            ? permsOf().includes('grant.manage')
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
      return [
        200,
        access.noElections ? [] : [...elections.values()].filter((e) => !e.unlisted).map(summary),
      ];
    if ((r = roster.api(method, path, body, query))) return r;
    if ((r = house.api(method, path, body, query))) return r;
    if ((r = personalApi({ method, path, body, access, created }))) return r;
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
    if ((r = lifecycle(method, path, body, query))) return r;
    if ((r = requestsApi(method, path, body))) return r;
    if ((r = vaultApi(method, path, body, query))) return r;
    if ((r = keygenApi(method, path, body))) return r;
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
      if (sub === '' && method === 'GET')
        return [
          200,
          {
            id: e.id,
            title: e.title,
            org: orgOf(e),
            // 확정 전에는 발급 키와 위원 키가 정해지지 않아 선거 정의가 없다
            // 기명투표는 발급 키도 위원 키도 없어서 선거 정의가 없다
            election: e.status === 'DRAFT' || e.ballotType === 'OPEN' ? null : e.election,
            contests: contestsOf(e),
            status: e.status,
            opensAt: e.opensAt,
            closesAt: e.closesAt,
            boxUrl: BOX_ORIGIN,
            rules: e.rules,
            turnoutVisibility: e.turnoutVisibility,
            visibility: e.visibility,
            turnoutRefreshMin: 10,
            ballotType: e.ballotType,
            ...openFields(e),
            extensions: e.extensions,
            endedAt: e.endedAt,
            endedReason: e.endedReason,
            forcedTally: e.forcedTally,
            keyMode: keyModeOf(e),
            publicKey: thresholdOf(e) ? thresholdKey(e) : null,
            closing: e.ballotType === 'OPEN' ? null : closingOf(e),
            me: {
              eligible: e.eligible,
              tokenIssuedAt: summary(e).tokenIssuedAt,
              trustee:
                e.trusteeIndex === null
                  ? null
                  : {
                      index: e.trusteeIndex,
                      keySubmitted: e.keys.has(e.trusteeIndex),
                      ...(thresholdOf(e)?.keyId ? { escrowKeyId: e.threshold.keyId } : {}),
                    },
              permissions: [...permsOf()].sort(),
            },
          },
        ];
      if (sub === '/token' && method === 'POST') {
        if (e.issued.has(SESSION.token))
          return [409, { code: 'TOKEN_ALREADY_ISSUED', message: '이미 투표권을 받았어요.' }];
        e.issued.add(SESSION.token);
        return [200, { blindSig: hex(C.token.blindSign(e.issuer, unhex(body.blinded))) }];
      }
      if (sub === '/admin') {
        if (!permsOf().includes('turnout.view_aggregate')) return forbidden;
        const draft = e.status === 'DRAFT';
        const open = e.ballotType === 'OPEN';
        const ballots = draft
          ? null
          : open
            ? voted(e)
            : e.votedBase
              ? voted(e) - 1
              : e.board.entries.length;
        return [
          200,
          {
            id: e.id,
            orgId: e.personal ? 'org-mine' : 'org1',
            org: orgOf(e),
            title: e.title,
            status: e.status,
            opensAt: e.opensAt,
            closesAt: e.closesAt,
            contests: e.election.contests.map((c, k) => ({
              title: c.title,
              type: typeOf(e, k),
              ...(c.type === 'ranked' ? { ranked: rankedSettings(c) } : {}),
              winRule: e.winRule,
              options: c.options.map((label, i) => ({
                label,
                number: label === '기권' ? null : i + 1,
                detail: materialsOf(e, i).length ? { materials: materialsOf(e, i) } : null,
              })),
            })),
            rules: e.rules,
            groupVersionId: 'gv3',
            categoryFilter: e.category ?? null,
            turnoutVisibility: e.turnoutVisibility,
            visibility: e.visibility,
            turnoutRefreshMin: 10,
            ballotType: e.ballotType,
            frozenAt: draft ? null : e.opensAt,
            rosterHash: draft ? null : 'ab'.repeat(32),
            electorate: draft ? null : e.electorate,
            issued: draft ? null : voted(e),
            ...openFields(e),
            ...(e.electorateMode === 'OPEN' && !draft
              ? { invalid: invalidOf(e), valid: voted(e) - invalidOf(e) }
              : {}),
            ...(e.electorateEmpty ? { electorateEmpty: true } : {}),
            boxBallots: open ? null : ballots,
            ballots,
            boxStatus: draft || open ? null : e.status === 'FROZEN' ? 'OPEN' : e.status,
            approvalRules: e.approvalRules,
            extensions: e.extensions,
            endedAt: e.endedAt,
            endedReason: e.endedReason,
            tallyReleasedAt: e.tallyReleasedAt,
            forcedTally: e.forcedTally,
            excluded: draft ? null : (e.roster?.filter((x) => x.excluded).length ?? 0),
            quorumPct: quorumOf(e),
            quorumMet: draft ? null : quorumMetOf(e),
            keyMode: keyModeOf(e),
            ...(thresholdOf(e)
              ? {
                  publicKey: thresholdKey(e),
                  keygen: keygenSummary(e),
                  decryptionsRequired: e.threshold.t,
                  closing: closingOf(e),
                }
              : {}),
            trustees: (open
              ? []
              : (e.trusteeUsers?.map((u) => people[u].name) ?? trusteeNames)
            ).map((name, index) => ({
              index,
              userId: e.trusteeUsers?.[index] ?? trusteeUser(e, index),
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
    // 투표함은 확정할 때 등록된다. 초안과 기명투표는 모른다.
    if (!e || e.status === 'DRAFT' || e.ballotType === 'OPEN') return notFound;
    // 개표 기준이 있는 선거는 기준 충족을 확인받기 전까지 부분 복호화를 받지 않는다
    const held = e.rules.quorum.enabled && !e.tallyReleasedAt && e.status !== 'PUBLISHED';
    const decryptions = () => ({
      submitted: [...e.decrypted].sort((a, b) => a - b),
      required: thresholdOf(e) ? e.threshold.t : e.election.trustees.length,
      ...(thresholdOf(e) ? { trustees: 3 } : {}),
      ...(held ? { held: true } : {}),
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
            chainHash: last ? last.chainHash : C.genesisOf(e.election),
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
      if (held)
        return [
          409,
          { code: 'DECRYPTION_HELD', message: '개표 기준 충족을 확인한 뒤에 낼 수 있습니다.' },
        ];
      if (e.decrypted.has(body.trustee))
        return [409, { code: 'ALREADY_SUBMITTED', message: '이미 제출했습니다.' }];
      if (thresholdOf(e)) {
        // 문턱 방식: 필요한 수가 모이면 더 받지 않는다. 낸 몫은 이미 낸 위원의 몫과 함께 조립해 본다
        const th = e.threshold;
        if (th.partials.size >= th.t)
          return [409, { code: 'ALREADY_TALLIED', message: '이미 집계했습니다.' }];
        try {
          const helper = [...th.partials.keys()][0];
          C.assembleTally(e.board, [th.partials.get(helper), body.shares], [helper, body.trustee]);
        } catch (err) {
          return [400, { code: 'BAD_PROOF', message: String(err.message ?? err) }];
        }
        th.partials.set(body.trustee, body.shares);
        e.decrypted.add(body.trustee);
        return [201, { status: e.status, ...decryptions() }];
      }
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
    patched,
    restoreScrap,
    actions,
    propose,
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
    thDraft,
    thBad,
    thClosed,
    act,
    /** 문턱 방식의 위원이 (권하지 않지만) 내려받아 둔 비밀 파일 */
    thresholdSecretFile: (e, i) => ({
      format: 'gpyo-trustee-secret/v1',
      electionId: e.id,
      index: i,
      secret: e.threshold.secrets[i],
      keyId: secretKeyId(e.threshold.secrets[i]),
    }),
    electionPublicKey: (e) => thresholdKey(e),
    g,
    roster,
    house,
    sc40,
    cl7,
    vault,
    make,
    iso,
    castAs,
    decryptAll,
    reviewItem,
    /** 다른 관리자가 승인해서 요청이 실행된 것으로 친다 */
    approveAs(a, userId) {
      a.approvals.push({
        approverId: userId,
        approverName: people[userId].name,
        approve: true,
        note: '',
        at: NOW.toISOString(),
      });
      execute(elections.get(a.electionId), a.kind, a);
      Object.assign(a, { status: 'EXECUTED', executedAt: NOW.toISOString() });
    },
    /** 개표 위원 화면의 점검을 처음 상태로 되돌린다 */
    resetTrustee() {
      Object.assign(vault, { passkey: null, phrase: null, rows: [], puts: [], bodies: [] });
      elections.get('e-i16').keys = new Set([0]);
      elections.delete('e-j16');
      closed.decrypted = new Set([0]);
      for (const e of [thDraft, thBad]) {
        startCeremony(e);
        e.threshold.posts = [];
      }
      act(thDraft, [0]);
      thClosed.threshold.partials = new Map([[0, thClosed.threshold.partials.get(0)]]);
      thClosed.decrypted = new Set([0]);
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
  /** 마일스톤만 둔 선거의 투표율 페이지: 막대의 눈금과, 같은 내용을 읽는 글 */
  async function milestoneChecks(page, name) {
    const list = page.getByRole('list', { name: '투표율 마일스톤' });
    await list.getByText('마일스톤 25% 달성').waitFor();
    await list.getByText('목표 50%까지 13명 남았어요').waitFor();
    await list.getByText('총투표 성립 66.7%까지 38명 남았어요').waitFor();
    if ((await page.locator('[data-mark="milestone"]').count()) !== 3)
      problems.push('[milestone] 투표율 막대에 눈금 세 개가 있어야 해요');
    if (await page.getByText(/개표 기준 \d/).count())
      problems.push('[milestone] 개표 기준이 없는 선거인데 개표 기준이 적혀 있어요');
    await shot(page, name);
  }
  /**
   * 위원이 공개키를 모두 낸 초안: 위원을 다시 지정하면 누가 다시 내야 하는지 알려 주고,
   * 선거 제목을 그대로 적어야 파기할 수 있으며, 파기하면 선거 목록으로 돌아간다.
   */
  async function draftDiscard(page, label) {
    backends.restoreScrap();
    await go(page, '/admin/elections/e-scrap');
    await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
    await page.getByText('키 2 / 2').waitFor();
    await page.getByRole('link', { name: '초안 고치기' }).waitFor();
    // 두 위원의 순서를 바꾸면 번호가 바뀌어 둘 다 공개키를 다시 내야 한다
    await page.getByLabel('개표 위원의 학번').fill('20245003, 20245002');
    await page.getByRole('button', { name: '위원 다시 지정' }).click();
    await page.getByText(/공개키를 다시 내야 하는 사람이 있어요: 도라지, 나목련/).waitFor();
    await page.getByText('키 0 / 2').waitFor();
    await shot(page, `admin-${label}-04o-draft-trustees-changed`);
    await page.getByRole('button', { name: '초안 파기' }).click();
    const dialog = page.getByRole('dialog', { name: '이 초안을 파기할까요?' });
    const confirm = dialog.getByRole('button', { name: '초안 파기' });
    if (!(await confirm.isDisabled()))
      problems.push('[discard] 선거 제목을 적지 않았는데 파기할 수 있어요');
    await dialog.getByLabel('파기할 선거 제목').fill('봄 축제 예산안');
    if (!(await confirm.isDisabled()))
      problems.push('[discard] 선거 제목이 다른데 파기할 수 있어요');
    await dialog.getByLabel('파기할 선거 제목').fill('봄 축제 예산안 투표');
    await shot(page, `admin-${label}-04p-draft-discard`, { full: false });
    await confirm.click();
    await page.waitForURL(`${WEB}/admin/elections`);
    await page.getByText('초안을 파기했어요.').waitFor();
    await page.getByText('제16대 G하우스장 선거').first().waitFor();
    if (await page.getByText('봄 축제 예산안 투표').count())
      problems.push('[discard] 파기한 초안이 선거 목록에 남아 있어요');
    if (backends.elections.has('e-scrap')) problems.push('[discard] 초안이 지워지지 않았어요');
    const logged = backends.access.audit.find((x) => x.action === 'election.delete');
    if (!logged || /title|name/.test(JSON.stringify(logged.detail)))
      problems.push('[discard] 감사 기록이 없거나 이름이 들어 있어요');
    await shot(page, `admin-${label}-04q-draft-discarded`);
    // 확정한 선거에는 파기가 없다
    await go(page, '/admin/elections/e-wing');
    await page.getByRole('heading', { name: '투표 시작을 기다리고 있어요' }).waitFor();
    if (await page.getByRole('button', { name: '초안 파기' }).count())
      problems.push('[discard] 확정한 선거에 초안 파기가 보여요');
  }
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
    await page.getByText(/투표율 페이지를 만들지 않은 선거이거나/).waitFor();
    await shot(page, 'voter-13-turnout-none');
    await go(page, '/elections/e-small/turnout');
    // 투표율 응답에는 선거 이름이 없다. 로그인하지 않으면 이름 없이 보여 준다.
    await page.getByRole('heading', { name: '투표율' }).waitFor();
    await page.getByText('37.5%').first().waitFor();
    await shot(page, 'voter-14-turnout-public-small');
    if (await page.getByText('선거인 24명').count())
      problems.push('[turnout] 소규모 선거인데 인원수가 보여요');
    // 개표 기준 없이 마일스톤만 둔 선거: 달성한 것과 남은 사람 수를 글로 읽을 수 있다
    await go(page, '/elections/e-mile/turnout');
    await milestoneChecks(page, 'voter-15-turnout-milestones');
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
    // 개표 기준과 마일스톤이 따로 적힌다
    await page
      .getByRole('list', { name: '투표율 마일스톤' })
      .getByText(/^목표 50%/)
      .waitFor();
    await page
      .getByText(/^개표 기준 33%/)
      .first()
      .waitFor();
    await shot(page, 'voter-11-turnout');

    await go(page, '/elections/e-c15/result');
    // 서버가 판정한 당선자가 제목으로 나온다
    await page.getByRole('heading', { name: '김하늘 당선' }).waitFor();
    await page.getByText('41표를 얻었어요. 최다 득표 기준이에요.').waitFor();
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

    // 기명투표: 투표권도 암호화도 없이 고른 선택지를 서버에 낸다. 투표함으로는 아무것도 가지 않는다.
    {
      const before = backends.log.length;
      await go(page, '/elections/e-open');
      await page.getByText('기명투표예요. 내가 무엇을 골랐는지 이름과 함께 기록돼요.').waitFor();
      await shot(page, 'voter-20-open-detail');
      await page.getByRole('button', { name: '투표하기' }).click();
      await page.getByRole('radiogroup').waitFor();
      await page.getByRole('radio').first().check({ force: true });
      await shot(page, 'voter-21-open-ballot');
      await page.getByRole('button', { name: '다음' }).click();
      await page.getByText('이대로 제출할까요?').waitFor();
      await shot(page, 'voter-22-open-confirm');
      if (await page.getByRole('button', { name: '표 열어 보기' }).count())
        problems.push('[open] 기명투표에는 암호화한 표가 없는데 열어 보기 단추가 있어요');
      await page.getByRole('button', { name: '제출하기' }).click();
      await page.getByText('투표가 완료됐어요').waitFor();
      await page.getByText('기명투표라 검증 코드가 없어요.').waitFor();
      await shot(page, 'voter-23-open-done');
      const mine = backends.elections.get('e-open').openBallots.get(SESSION.user.id);
      if (JSON.stringify(mine) !== '[0]')
        problems.push(`[open] 서버에 기록된 내 표: ${JSON.stringify(mine)}`);
      const calls = backends.log.slice(before);
      if (calls.some((c) => c.to === 'box'))
        problems.push('[open] 기명투표인데 투표함으로 요청이 갔어요');
      if (calls.some((c) => c.path.endsWith('/token')))
        problems.push('[open] 기명투표인데 투표권을 받으려 했어요');
      if (await page.evaluate(() => Object.keys(localStorage).some((k) => k.includes('e-open'))))
        problems.push('[open] 기명투표인데 이 기기에 투표권이나 검증 코드가 남았어요');
      await go(page, '/elections/e-open');
      await page.getByText('투표를 마쳤어요').waitFor();
      await shot(page, 'voter-24-open-detail-voted');
    }
    // 연장한 선거와 취소한 선거의 안내
    await go(page, '/elections/e-ext');
    await page.getByText('투표 기간이 연장됐어요.').waitFor();
    await page.getByText('원래 마감').waitFor();
    await shot(page, 'voter-25-extended');
    await go(page, '/elections/e-cancel/result');
    await page.getByText('안건을 올린 쪽에서 발의를 거둬서').waitFor();
    await shot(page, 'voter-26-cancelled');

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
    // 개표 기준이 있는 선거는 기준 충족을 확인해야 투표함이 부분 복호화를 받는다
    if (!backends.closed.tallyReleasedAt) {
      await page.getByText('투표율이 기준을 넘었는지 먼저 확인해야').waitFor();
      if (
        (await page.getByRole('button', { name: /열고 제출$/ }).count()) ||
        (await page.getByRole('button', { name: '비밀키 파일로 제출' }).count())
      )
        bad('개표 기준을 확인하기 전인데 부분 복호화를 낼 수 있어요');
      await shot(page, `${tag}-11a-held`);
      await page.getByRole('button', { name: '개표 기준 확인' }).click();
      await page.getByText('맡겨 둔 비밀키를 열면').waitFor();
      if (!backends.closed.tallyReleasedAt) bad('개표 기준 확인이 서버에 들어가지 않았어요');
    }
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
  // ── 문턱 방식(실험 기능): 선거 양식의 방식 고르기, 키 절차, 불만과 다시 시작, 필요한 수만 모여 개표하기 ──
  async function thresholdFlow(width, height) {
    const tag = `threshold-${width}`;
    const bad = (msg) => problems.push(`[${tag}] ${msg}`);
    backends.resetTrustee();
    const { thDraft, thBad, thClosed, vault: v } = backends;
    const { context, page } = await open({ width, height });
    await virtualAuthenticator(context, page, true);
    const fingerprint = async () =>
      (await page.getByRole('group', { name: '선거 공개키' }).first().innerText()).replace(
        /\s+/g,
        '',
      );

    // 1. 선거 양식: 방식을 고르면 실험 기능이라는 설명과 필요한 위원 수가 나온다
    await go(page, '/admin/elections/new');
    const picker = page.getByRole('radiogroup', { name: '개표에 필요한 위원' });
    await picker.waitFor();
    if (!(await picker.getByRole('radio', { name: '전원 참여' }).isChecked()))
      bad('기본 방식이 전원 참여가 아니에요');
    if (await page.getByLabel('개표에 필요한 위원 수').count())
      bad('전원 참여인데 필요한 위원 수를 물어요');
    await picker.getByRole('radio', { name: '일부만 (실험 기능)' }).click();
    await page.getByText('실험 기능이에요. 개표 위원 가운데 여기서 정한 수만 모이면').waitFor();
    await page.getByText('아직 외부 검토를 받지 않았어요').waitFor();
    await page.getByLabel('개표에 필요한 위원 수').fill('3');
    await picker.scrollIntoViewIfNeeded();
    await shot(page, `${tag}-01-form-picker`);
    // 초안을 고칠 때: 저장된 방식이 그대로 보이고, 위원 수와 같게 잡으면 이점이 없다고 알린다
    await go(page, '/admin/elections/e-th1/edit');
    await picker.waitFor();
    if (!(await picker.getByRole('radio', { name: '일부만 (실험 기능)' }).isChecked()))
      bad('문턱 방식의 초안인데 양식에 전원 참여로 보여요');
    await page.getByLabel('개표에 필요한 위원 수').fill('3');
    await page.getByText('문턱 방식을 쓰는 이점이 없어요').waitFor();
    await page.getByText('필요한 위원 수를 바꾸면 진행하던 키 절차는 버리고').waitFor();
    await picker.scrollIntoViewIfNeeded();
    await shot(page, `${tag}-02-form-edit-warnings`);

    // 2. 키 절차: 보관을 준비하고, 비밀을 만들어 맡긴 뒤 첫 기록(키 내기)을 올린다
    await go(page, '/elections/e-th1/trustee');
    await page.getByText('2번 위원').waitFor();
    await page.getByText('개표 위원 3명 중 2명이 모이면 개표해요').waitFor();
    await page.getByText('1. 키 절차').waitFor();
    await page.getByText('먼저 위에서 키 보관을 준비해 주세요.').waitFor();
    await shot(page, `${tag}-03-ceremony-intro`);
    await page.getByRole('button', { name: '키 보관 준비하기' }).click();
    const list = page.getByRole('list', { name: '복구 문구 낱말' });
    await list.waitFor();
    const words = await list.locator('li span:last-child').allTextContents();
    await page.getByRole('button', { name: '보관했어요', exact: true }).click();
    await page.getByRole('button', { name: '네, 보관했어요' }).click();
    const labels = await page.locator('label span', { hasText: /번째 낱말$/ }).allTextContents();
    for (const [i, input] of (await page.getByLabel(/번째 낱말$/).all()).entries())
      await input.fill(words[Number(labels[i].match(/\d+/)[0]) - 1]);
    await page.getByRole('button', { name: '확인하고 패스키 만들기' }).click();
    await page.getByText('패스키와 복구 문구를 등록했어요.').waitFor();
    await page.getByRole('button', { name: '비밀 만들고 시작', exact: true }).click();
    await page.getByText('3번 김지스트 위원이 키 내기 단계를 마치기를 기다리고 있어요').waitFor();
    await shot(page, `${tag}-04-ceremony-key-posted`);
    const th = thDraft.threshold;
    if (!th.keygen.keys[1]) bad('내 통신 키가 기록에 들어가지 않았어요');
    const row = v.rows.find((x) => x.electionId === 'e-th1');
    if (!row || row.h !== th.keyId) bad('보관분이 키 절차에 알린 비밀의 것이 아니에요');
    if (!row?.passkeyVerifiedAt) bad('맡긴 뒤 되받아 풀어 본 기록이 없어요');
    // 권하지 않는 덤: 비밀 파일. 형식 이름이 전원 방식의 비밀키 파일과 다르다
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: '비밀을 파일로도 내려받기' }).click(),
    ]);
    if (download.suggestedFilename() !== 'gpyo-trustee-secret-e-th1-1.json')
      bad(`비밀 파일 이름: ${download.suggestedFilename()}`);
    const file = JSON.parse(require('node:fs').readFileSync(await download.path(), 'utf8'));
    if (file.format !== 'gpyo-trustee-secret/v1' || file.keyId !== th.keyId)
      bad('비밀 파일의 형식이나 식별값이 달라요');
    const leaked = () => [...v.bodies, ...th.posts].join('\n').includes(file.secret);
    if (leaked()) bad('비밀이 서버로 갔어요');

    // 다른 위원들이 키를 내고 조각을 나누면, 열어 둔 화면이 내 차례(조각 나누기, 확인)를 이어서 올린다
    backends.act(thDraft);
    await page.getByText('위원이 확인 단계를 마치기를 기다리고 있어요').waitFor({ timeout: 30000 });
    await shot(page, `${tag}-05-ceremony-confirm-waiting`);
    if (!th.keygen.deals[1] || !th.keygen.confirms[1])
      bad('열어 둔 화면이 내 차례의 기록을 이어서 올리지 않았어요');
    // 관리자가 보는 진행 상태
    await go(page, '/admin/elections/e-th1');
    await page.getByText('키 절차는 확인 단계예요.').waitFor();
    await page.getByText('위원 전원이 키 절차를 마쳐야 확정할 수 있어요.').waitFor();
    await shot(page, `${tag}-06-admin-ceremony-running`);

    // 화면을 새로 열면 비밀은 메모리에 없다. 절차가 끝나면 공개키를 보여 주고, 비밀을 열어 내 몫까지 확인한다
    await go(page, '/elections/e-th1/trustee');
    await page.getByRole('button', { name: '패스키로 비밀 열고 이어서 하기' }).waitFor();
    await shot(page, `${tag}-07-ceremony-locked`);
    backends.act(thDraft);
    await page.getByText('키 절차가 끝났어요.').waitFor({ timeout: 30000 });
    await page.getByText('이 값을 다른 개표 위원들과 직접 견줘 주세요.').waitFor();
    const key = backends.electionPublicKey(thDraft);
    if ((await fingerprint()) !== key) bad('위원 화면의 선거 공개키가 기록의 것과 달라요');
    await page.getByRole('button', { name: '패스키로 내 몫 확인' }).click();
    await page.getByText('내 키와 확인이 기록에 들어 있고, 내 몫도 맞아요.').waitFor();
    await shot(page, `${tag}-08-ceremony-done`);
    if (leaked()) bad('비밀이 서버로 갔어요');
    await go(page, '/admin/elections/e-th1');
    await page.getByText('모두 같다는 답을 들은 뒤에 확정해 주세요.').waitFor();
    if ((await fingerprint()) !== key) bad('관리 화면의 선거 공개키가 위원 화면의 것과 달라요');
    if (
      !(await page
        .getByRole('button', { name: '설정과 명부 확정' })
        .isEnabled()
        .catch(() => true))
    )
      bad('키 절차가 끝났는데 확정할 수 없어요');
    await shot(page, `${tag}-09-admin-ceremony-complete`);

    // 3. 틀린 조각: 다른 위원이 나에게만 틀린 조각을 보냈다. 확인 대신 알리게 하고, 알리면 절차가 무효가 된다
    await go(page, '/elections/e-th2/trustee');
    await page.getByRole('button', { name: '패스키로 비밀 만들고 시작' }).click();
    await page.getByText('위원이 키 내기 단계를 마치기를 기다리고 있어요').waitFor();
    backends.act(thBad);
    const complain = page.getByRole('button', { name: '틀린 조각을 받았다고 알리기' });
    await complain.waitFor({ timeout: 30000 });
    await page.getByText('1번 이선관 위원이 보낸 조각이 공개된 값과 맞지 않아요.').waitFor();
    await shot(page, `${tag}-10-complaint-prompt`);
    if (thBad.threshold.keygen.confirms[1]) bad('틀린 조각을 받았는데 확인을 올렸어요');
    const voided = thBad.threshold.keygen.ceremony;
    await complain.click();
    await page.getByText('이 키 절차는 무효가 됐어요.').waitFor();
    await shot(page, `${tag}-11-ceremony-aborted`);
    await go(page, '/admin/elections/e-th2');
    await page.getByText('키 절차가 무효가 됐어요.').first().waitFor();
    await page
      .getByText(
        '2번 박공정 위원이 1번 이선관 위원에게서 틀린 조각을 받았다고 알렸어요. 공개된 값으로 확인해 보니 조각이 정말 틀렸어요.',
      )
      .waitFor();
    await shot(page, `${tag}-12-admin-complaint`);
    await page.getByRole('button', { name: '키 절차 다시 시작' }).click();
    await page.getByRole('dialog', { name: '키 절차를 다시 시작할까요?' }).waitFor();
    await shot(page, `${tag}-13-admin-restart-dialog`, { full: false });
    await page.getByRole('button', { name: '다시 시작', exact: true }).click();
    await page.getByText('키 절차는 키 내기 단계예요.').waitFor();
    if (thBad.threshold.keygen.ceremony === voided) bad('다시 시작했는데 절차의 이름이 그대로예요');
    await shot(page, `${tag}-14-admin-restarted`);
    // 다시 시작한 절차에서는 맡겨 둔 비밀을 그대로 쓴다
    await go(page, '/elections/e-th2/trustee');
    await page.getByRole('button', { name: '패스키로 비밀 열고 이어서 하기' }).click();
    await page.getByText('위원이 키 내기 단계를 마치기를 기다리고 있어요').waitFor();
    if (v.rows.filter((x) => x.electionId === 'e-th2').length !== 1)
      bad('다시 시작한 절차에서 비밀을 새로 만들었어요');

    // 4. 마감된 선거: 위원 3명 중 2명이 내면 개표한다. 한 명은 이미 냈다
    await go(page, '/elections/e-th3');
    await page.getByText('개표 위원 3명 중 2명이 모이면 개표해요').waitFor();
    if ((await fingerprint()) !== backends.electionPublicKey(thClosed))
      bad('선거 안내의 선거 공개키가 달라요');
    await shot(page, `${tag}-15-detail`);
    await go(page, '/admin/elections/e-th3/tally');
    await page.getByText('위원 3명 중 2명이 필요해요. 지금 1명이 제출했어요.').waitFor();
    await page.getByText('아무나 2명이 내면 개표할 수 있어요').waitFor();
    await shot(page, `${tag}-16-admin-tally-1-of-2`);
    // 파일로 보관하던 비밀을 보관소로 옮긴다
    await go(page, '/elections/e-th3/trustee');
    await page.getByText('3번 위원').waitFor();
    await page.getByLabel('맡길 비밀 파일').setInputFiles({
      name: 'secret.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backends.thresholdSecretFile(thClosed, 2))),
    });
    await page.getByRole('button', { name: '패스키로 맡기기' }).click();
    await page.getByText('맡겨 둠').waitFor();
    await page.reload();
    await page.getByText('맡겨 둠').waitFor();
    // 마감 공고: 기록 수와 끝 값을 보여 주고, 서버가 알려 준 값이라고 밝힌다
    await page.getByText('게시판 기록 수').waitFor();
    await page.getByText('7건', { exact: true }).waitFor();
    await page.getByText('이 값은 서버가 알려 준 것이에요.').waitFor();
    await page.getByText('개표에 필요한 2명 중 1명이 냈어요.').waitFor();
    await shot(page, `${tag}-17-closing-notice`);
    // 서버가 알려 준 끝 값이 내려받은 게시판과 다르면 복호화하지 않는다
    thClosed.closingOverride = { entries: 6, head: thClosed.board.entries[5].chainHash };
    await page.reload();
    await page.getByText('6건', { exact: true }).waitFor();
    await page.getByRole('button', { name: '패스키로 열고 제출' }).click();
    await page.getByRole('alert').first().waitFor({ timeout: 120000 });
    await shot(page, `${tag}-18-board-mismatch`);
    if (thClosed.decrypted.has(2)) bad('공고와 다른 게시판인데 부분 복호화를 냈어요');
    thClosed.closingOverride = null;
    await page.reload();
    await page.getByText('7건', { exact: true }).waitFor();
    await page.getByRole('button', { name: '패스키로 열고 제출' }).click();
    await page.getByText('합계에 대한 내 몫을 냈어요').waitFor({ timeout: 120000 });
    if (!thClosed.decrypted.has(2)) bad('내 몫이 투표함에 들어가지 않았어요');
    await shot(page, `${tag}-19-decrypted`);
    await go(page, '/admin/elections/e-th3/tally');
    await page.getByText('위원 3명 중 2명이 필요해요. 지금 2명이 제출했어요.').waitFor();
    await page.getByText('내지 않아도 돼요').waitFor();
    await shot(page, `${tag}-20-admin-tally-2-of-2`);
    await context.close();
    console.log(`${tag}: ok`);
  }
  await thresholdFlow(390, 844);
  await thresholdFlow(1280, 1040);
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
    // 기명투표와 연장한 선거의 안내, 취소 공고
    await go(page, '/elections/e-open');
    await page.getByText('기명투표예요. 내가 무엇을 골랐는지 이름과 함께 기록돼요.').waitFor();
    await shot(page, 'voter-1280-20-open-detail');
    await go(page, '/elections/e-ext');
    await page.getByText('투표 기간이 연장됐어요.').waitFor();
    await shot(page, 'voter-1280-25-extended');
    await go(page, '/elections/e-cancel/result');
    await page.getByText('안건을 올린 쪽에서 발의를 거둬서').waitFor();
    await shot(page, 'voter-1280-26-cancelled');
    await go(page, '/elections/e-mile/turnout');
    await milestoneChecks(page, 'voter-1280-15-turnout-milestones');
    await go(page, '/elections/e-mile');
    await page.getByText('마일스톤 25%, 목표 50%, 총투표 성립 66.7%').waitFor();
    await shot(page, 'voter-1280-15b-detail-milestones');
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
    // 단체가 없어도 새 선거 화면이 바로 열린다. 단체는 따로 만든다.
    await page.getByRole('heading', { name: '투표 규칙을 정해 주세요' }).waitFor();
    await go(page, '/orgs/new');
    await page.getByRole('heading', { name: /투표를 열 단체를/ }).waitFor();
    await shot(page, `org-${label}-04-create-org`);
    await page.getByRole('button', { name: '단체 만들기' }).click();
    await page.getByText('단체 이름을 2자 이상 적어 주세요.').waitFor();
    // 한도 10개를 다 쓴 사람: 만들 수 없고, 한도를 늘려 달라고 요청할 수 있다
    backends.access.quota.used = 10;
    await go(page, '/orgs/new');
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
    await go(page, '/orgs/new');
    await page.getByText('운영진의 말: 어디에 쓰는지 조금 더 알려 주세요.').waitFor();
    await ask.waitFor();
    await shot(page, `org-${label}-04d-quota-rejected`);
    // 승인되면 한도가 늘고 다시 만들 수 있다
    Object.assign(backends.access.quota, { quota: 20 });
    Object.assign(backends.access.quota.request, { status: 'APPROVED', granted: 20, note: null });
    await go(page, '/orgs/new');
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
    await page.getByText('비밀투표, 순위 선택').waitFor();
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
    await page.getByText('1순위 기준 김하늘 4, 박바다 3, 이산들 3, 최구름 1').waitFor();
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
    // 위원이 공개키를 다 내지 않은 초안에서도 고치기와 파기가 보인다 (명단 삭제를 막는 초안의 링크가 여기로 온다)
    await page.getByRole('link', { name: '초안 고치기' }).waitFor();
    await page.getByRole('button', { name: '초안 파기' }).waitFor();
    await shot(page, `admin-${label}-04a-draft`);
    await draftDiscard(page, label);
    // 마일스톤만 둔 선거의 진행 현황과 개표 화면
    await go(page, '/admin/elections/e-mile');
    await page.getByText('투표가 진행 중이에요').waitFor();
    {
      const list = page.getByRole('list', { name: '투표율 마일스톤' });
      await list.getByText('마일스톤 25% 달성').waitFor();
      await list.getByText('목표 50%까지 13명 남았어요').waitFor();
      if ((await page.locator('[data-mark="milestone"]').count()) !== 3)
        problems.push('[milestone] 진행 현황의 막대에 눈금 세 개가 있어야 해요');
      if (await page.getByText('기준 구간').count())
        problems.push('[milestone] 개표 기준이 없는데 기준 구간 설명이 보여요');
    }
    await shot(page, `admin-${label}-04n-monitor-milestones`);
    await go(page, '/admin/elections/e-mile/tally');
    await page.getByText('총투표 성립 66.7%까지 38명 남았어요').waitFor();
    await page.getByText(/이 선거에는 개표 기준이 없어요/).waitFor();
    await shot(page, `admin-${label}-05f-tally-milestones`);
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
    await page.getByRole('button', { name: '박바다 탈락' }).click();
    await page.getByRole('dialog').getByText('박바다 후보를 탈락으로 정할까요?').waitFor();
    await page.getByRole('dialog').getByRole('button', { name: '탈락으로 정하기' }).click();
    await page.getByText('김하늘 당선').waitFor();
    await page.getByText('선거관리 기구가 정한 순서대로 탈락시켰어요').waitFor();
    if (await page.getByText('탈락할 후보를 정해 주세요').count())
      problems.push('[ranked] 동률을 정했는데 아직 정하라고 해요');
    if (JSON.stringify(backends.cl7.tieOrder) !== '[1]')
      problems.push(`[ranked] 서버에 간 탈락 순서: ${JSON.stringify(backends.cl7.tieOrder)}`);
    await shot(page, `admin-${label}-05c-tally-ranked-decided`);

    // ── 선거 하나의 관리 화면: 초안 고치기, 선거인 명부, 수동 승인, 참여 현황, 다자 승인, 권한 ──
    const wide = label === '1280';
    const section = (name) =>
      page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const dialog = page.getByRole('dialog');
    // 초안 고치기: 저장해 둔 설정이 채워져 있고, 저장하면 PATCH 로 덮어쓴다
    await go(page, '/admin/elections/e-i16/edit');
    await page.getByRole('heading', { name: '투표 규칙을 고쳐 주세요' }).waitFor();
    if ((await page.getByLabel('선거 이름').inputValue()) !== '제16대 I하우스장 선거')
      problems.push('[edit] 초안의 선거 이름이 채워지지 않았어요');
    if ((await page.getByLabel('후보 (한 줄에 하나, 기호순)').inputValue()) !== '나목련')
      problems.push('[edit] 초안의 후보가 채워지지 않았어요');
    await page.getByRole('radio', { name: '기명투표' }).click();
    // 넓은 화면에서는 개표 기준을 둔 채 연장을 켜고, 좁은 화면에서는 개표 기준 없이 마일스톤만 둔다
    if (wide) await page.getByRole('switch', { name: '연장 허용' }).click();
    else await page.getByRole('radio', { name: '개표 기준 없음' }).click();
    {
      const add = page.getByRole('button', { name: '마일스톤 추가' });
      await add.click();
      await add.click();
      await page.getByLabel('마일스톤 1 투표율').fill('75');
      await page.getByLabel('마일스톤 1 이름').fill('총투표 성립');
      await page.getByLabel('마일스톤 2 투표율').fill('75');
      await page.getByText('같은 투표율의 마일스톤이 또 있어요.').first().waitFor();
      await page.getByLabel('마일스톤 2 투표율').fill('33.3');
      if (await page.getByText('같은 투표율의 마일스톤이 또 있어요.').count())
        problems.push('[milestone] 고친 뒤에도 잘못이 남아 있어요');
      for (let i = 0; i < 3; i++) await add.click();
      if (!(await add.isDisabled()))
        problems.push('[milestone] 마일스톤을 다섯 개 넘게 더할 수 있어요');
      for (const n of [5, 4, 3])
        await page.getByRole('button', { name: `마일스톤 ${n} 삭제` }).click();
      await add.scrollIntoViewIfNeeded();
    }
    await shot(page, `admin-${label}-04b-edit`);
    await page.getByRole('button', { name: '초안 저장' }).click();
    await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
    {
      const sent = backends.patched.pop();
      if (
        sent?.ballotType !== 'OPEN' ||
        sent.rules.extension.enabled !== wide ||
        sent.rules.quorum.enabled !== wide ||
        JSON.stringify(sent.rules.milestones) !==
          JSON.stringify([{ percent: 33.3 }, { percent: 75, label: '총투표 성립' }]) ||
        sent.title !== '제16대 I하우스장 선거'
      )
        problems.push(`[edit] 초안 저장 본문: ${JSON.stringify(sent)}`);
    }
    await page.getByRole('link', { name: '초안 고치기' }).waitFor();
    // 확정한 선거는 고치는 화면이 열리지 않는다
    await go(page, '/admin/elections/e-wing/edit');
    await page.getByRole('heading', { name: '이미 확정한 선거예요' }).waitFor();
    await shot(page, `admin-${label}-04c-edit-frozen`);

    // 투표 시작 전: 선거인 명부를 고친다. 넓은 화면에서는 한 명을 더하고, 좁은 화면에서는 전부 비운다.
    await go(page, '/admin/elections/e-wing');
    await page.getByRole('heading', { name: '투표 시작을 기다리고 있어요' }).waitFor();
    {
      const wing = backends.elections.get('e-wing');
      const roster = section('선거인 명부');
      await roster.getByRole('button', { name: '선거인 추가' }).waitFor();
      // 명부는 접혀 있다가 누르면 펴진다
      if (await roster.getByLabel('선거인 찾기').count())
        problems.push('[electorate] 누르기 전에 명부가 펴져 있어요');
      await roster.getByRole('button', { name: '명부 보기' }).click();
      await roster.getByLabel('선거인 찾기').waitFor();
      if (await roster.getByText('20245002').count())
        problems.push('[electorate] 학번이 가려지지 않았어요');
      if (wide) {
        await roster.getByRole('switch', { name: '학번 전체 보기' }).click();
        await roster.getByText('20245002').waitFor();
        await roster.getByRole('button', { name: '선거인 추가' }).click();
        const submit = roster.getByRole('button', { name: '선거인 추가' }).last();
        await roster.getByLabel('학번', { exact: true }).fill('2025900');
        await roster.getByLabel('이름').fill('한새내기');
        await roster.getByLabel('바꾸는 이유').fill('1월 12일에 가입한 회원이에요.');
        if (!(await submit.isDisabled()))
          problems.push('[electorate] 학번이 8자리가 아닌데 추가할 수 있어요');
        await roster.getByLabel('학번', { exact: true }).fill('20259001');
        await shot(page, `admin-${label}-04d-electorate-adding`);
        await submit.click();
        await dialog.getByText('한새내기 20259001 님이 이 선거에서 투표할 수 있게 돼요.').waitFor();
        await dialog.getByRole('button', { name: '선거인 추가' }).click();
        await roster.getByText('명부를 바꿨어요. 지금 선거인은 65명이에요.').waitFor();
        await roster.getByLabel('선거인 찾기').fill('한새내기');
        await roster.getByRole('button', { name: '한새내기 고치기' }).waitFor();
        await roster.getByText('직접 추가').waitFor();
        if (wing.roster.length !== 65 || wing.roster[64].studentId !== '20259001')
          problems.push('[electorate] 추가한 사람이 서버의 명부에 없어요');
        await shot(page, `admin-${label}-04e-electorate-added`);
      } else {
        await shot(page, `admin-${label}-04d-electorate`);
        await roster.getByRole('button', { name: '명부 비우기' }).click();
        await roster.getByLabel('바꾸는 이유').fill('명단을 잘못 골라서 새로 가져오려고 해요.');
        await roster.getByRole('button', { name: '명부 비우기' }).last().click();
        const confirm = dialog.getByRole('button', { name: '명부 비우기' });
        await dialog.getByRole('textbox').fill('WING 회장');
        if (!(await confirm.isDisabled()))
          problems.push('[electorate] 선거 제목을 다 적지 않았는데 명부를 비울 수 있어요');
        await dialog.getByRole('textbox').fill('WING 회장 선거');
        await shot(page, `admin-${label}-04e-electorate-clearing`, { full: false });
        await confirm.click();
        await roster.getByText('명부가 비어 있어요.').waitFor();
        await page.getByText('선거인 명부가 비어 있어요.').waitFor();
        if (wing.roster.length !== 0 || !wing.electorateEmpty)
          problems.push('[electorate] 서버의 명부가 비지 않았어요');
        await shot(page, `admin-${label}-04f-electorate-empty`);
      }
    }

    // 투표 중: 명부는 보기만 하고, 참여 현황을 보고 내보낸다. 선거에만 건 권한도 여기서 준다.
    const participationCalls = () =>
      backends.log.filter((c) => c.path.startsWith('/v1/elections/e-g16/participation')).length;
    const participationBefore = participationCalls();
    await go(page, '/admin/elections/e-g16');
    await page.getByText('투표가 진행 중이에요').waitFor();
    {
      const roster = section('선거인 명부');
      await roster.getByText('투표가 시작된 뒤에는 명부를 고칠 수 없어요.').waitFor();
      if (await roster.getByRole('button', { name: /추가|고치기|지우기|비우기|가져오기/ }).count())
        problems.push('[electorate] 투표가 시작됐는데 명부를 고치는 단추가 있어요');
      await section('수동 승인').getByText('윤새봄').waitFor();
      const part = section('참여 현황');
      const calls = () => participationCalls() - participationBefore;
      if (calls()) problems.push('[participation] 누르기 전에 참여 현황을 불러왔어요');
      await part.getByRole('button', { name: '참여 현황 보기' }).click();
      await part.getByText('투표권을 받은 사람', { exact: true }).waitFor();
      await part.getByText('아직 받지 않은 사람', { exact: true }).waitFor();
      await part.getByText('사람과 표를 이어 볼 수 없어서').waitFor();
      await part.getByRole('cell', { name: '아직', exact: true }).first().waitFor();
      if (await part.getByText(/^2024\d{4}$/).count())
        problems.push('[participation] 학번이 가려지지 않았어요');
      await shot(page, `admin-${label}-04g-participation`);
      if (wide) {
        await part.getByRole('switch', { name: '참여 현황의 학번 전체 보기' }).click();
        await part
          .getByText(/^2024\d{4}$/)
          .first()
          .waitFor();
        await part.getByRole('button', { name: '이 조건으로 파일 내보내기' }).click();
        await dialog.getByText('선거 관리에 필요한 일에만 쓰고').waitFor();
        await shot(page, `admin-${label}-04h-participation-export`, { full: false });
        const [file] = await Promise.all([
          page.waitForEvent('download'),
          dialog.getByRole('button', { name: '내보내기' }).click(),
        ]);
        if (file.suggestedFilename() !== 'gpyo-participation-e-g16-pending.csv')
          problems.push(`[participation] 파일 이름: ${file.suggestedFilename()}`);
        const text = readFileSync(await file.path(), 'utf8');
        const lines = text.replace(/^\uFEFF/, '').split('\n');
        if (
          lines[0] !== '학번,이름,분류,투표권,비고' ||
          lines.some((l, i) => i && !/,아직,/.test(l))
        )
          problems.push(`[participation] 내보낸 파일의 내용이 예상과 달라요: ${lines.slice(0, 3)}`);
        await part.getByText(`${lines.length - 1}명을 파일로 저장했어요.`).waitFor();
      } else {
        await part.getByRole('radio', { name: '받음' }).click();
        await part.getByRole('cell', { name: '받음', exact: true }).first().waitFor();
        await part.getByLabel('참여 현황에서 찾기').fill('없는사람');
        await part.getByText('찾는 사람이 없어요.').waitFor();
      }
      // 볼 때마다, 내보낼 때마다 감사 기록이 남고 거기에 이름과 학번은 없다
      const audited = backends.access.audit.filter((x) => x.action.startsWith('participation.'));
      if (!audited.length || audited.some((x) => /name|studentId/.test(JSON.stringify(x.detail))))
        problems.push('[participation] 감사 기록이 없거나 이름, 학번이 들어 있어요');

      const waiting = section('승인이 필요한 일');
      await waiting.getByText('조기 종료', { exact: true }).waitFor();
      const grants = section('이 선거의 권한');
      // 권한은 화면 너비마다 새로 준다 (한 너비를 마칠 때마다 권한을 처음으로 되돌린다)
      await grants.getByLabel('권한을 줄 사람의 학번이나 이메일').fill('20245002');
      await grants.getByLabel('줄 역할').selectOption('OBSERVER');
      await grants.getByRole('button', { name: '권한 주기' }).click();
      await grants.getByText(/나목련님에게 .+ 역할을 줬어요/).waitFor();
      await grants.getByRole('button', { name: /^나목련 .+ 회수$/ }).waitFor();
      if (!wide) {
        // 좁은 화면에서는 다른 관리자의 조기 종료 요청을 반려하고, 방금 준 권한을 회수한다
        const row = waiting.getByRole('listitem').filter({ hasText: '조기 종료' });
        await row.getByRole('button', { name: '반려', exact: true }).click();
        const reject = row.getByRole('button', { name: '반려하기' });
        if (!(await reject.isDisabled())) problems.push('[actions] 이유 없이 반려할 수 있어요');
        await row.getByRole('textbox').fill('아직 투표하지 않은 사람이 많아요.');
        await reject.click();
        await row.getByText('반려됨').waitFor();
        await grants.getByRole('button', { name: /^나목련 .+ 회수$/ }).click();
        await dialog.getByRole('button', { name: '회수하기' }).click();
        await grants.getByText('이 선거에만 권한을 받은 사람은 아직 없어요.').waitFor();
        if (backends.elections.get('e-g16').status !== 'OPEN')
          problems.push('[actions] 반려했는데 선거가 끝났어요');
      }
      await shot(page, `admin-${label}-04i-election-sections`);
    }

    // 심사 권한만 받은 사람: 명부와 수동 승인만 보이고, 설정과 진행, 참여 현황, 권한은 보이지 않는다
    backends.access.electionPerms = ['electorate.view', 'eligibility.review'];
    await go(page, '/admin/elections/e-g16');
    await page.getByRole('heading', { name: '이 선거에서 맡은 일' }).waitFor();
    await section('수동 승인').getByText('윤새봄').waitFor();
    // 넓은 화면에서 수동 승인으로 한 명이 늘어난 뒤라 좁은 화면에서는 313명이다
    await section('선거인 명부')
      .getByText(/^31[23]명$/)
      .waitFor();
    for (const hidden of ['참여 현황', '이 선거의 권한', '선거 진행'])
      if (await page.getByRole('heading', { name: hidden, exact: true }).count())
        problems.push(`[reviewer] 심사 권한만 있는데 "${hidden}"이 보여요`);
    if (await page.getByRole('link', { name: '초안 고치기' }).count())
      problems.push('[reviewer] 심사 권한만 있는데 설정을 고치는 링크가 보여요');
    await shot(page, `admin-${label}-04j-reviewer-only`);
    backends.access.electionPerms = null;

    // 연장한 선거: 연장 요청이 승인을 기다리고, 참여 현황은 다른 관리자가 승인해야 볼 수 있다
    await go(page, '/admin/elections/e-ext');
    await page.getByText('투표가 진행 중이에요').waitFor();
    {
      const part = section('참여 현황');
      await page.getByText(/투표 기간을 [12]번 연장했어요/).waitFor();
      await part.getByRole('button', { name: '참여 현황 보기' }).click();
      await part.getByText('다른 관리자 1명의 승인을 받아야 볼 수 있습니다.').waitFor();
      if (wide) {
        await section('선거 진행').getByText('승인을 기다리는 요청이 이미 있어요.').waitFor();
        await part.getByRole('button', { name: '열람 요청하기' }).click();
        await part.getByLabel('참여 현황을 보려는 이유').fill('선거 시행세칙에 따른 투표 독려');
        await part.getByRole('button', { name: '열람 요청하기' }).click();
        await dialog.getByRole('button', { name: '요청하기' }).click();
      }
      await part.getByText('열람 요청이 승인을 기다리고 있어요.').waitFor();
      if (await part.getByRole('table').count())
        problems.push('[participation] 승인 전인데 명단이 보여요');
      await shot(page, `admin-${label}-04k-extended`);
    }

    // 마감했지만 개표 기준에 못 미친 선거: 미개표 종결은 다른 관리자가 승인해야 한다
    await go(page, '/admin/elections/e-low');
    await page.getByRole('heading', { name: '개표 기준에 못 미쳤어요' }).waitFor();
    {
      const progress = section('선거 진행');
      const waiting = section('승인이 필요한 일');
      if (wide) {
        await progress.getByRole('button', { name: '미개표 종결' }).click();
        await progress
          .getByLabel('개표하지 않고 끝내는 이유')
          .fill('연장하고도 개표 기준 50%에 못 미쳤어요.');
        await progress.getByRole('button', { name: '승인 요청하기' }).click();
        await dialog.getByText('다른 관리자 1명이 승인하면 실행돼요.').waitFor();
        await dialog.getByRole('button', { name: '요청하기' }).click();
        await progress.getByText('미개표 종결 요청을 남겼어요.').waitFor();
        await waiting.getByRole('button', { name: '요청 거두기' }).waitFor();
        if (backends.elections.get('e-low').status !== 'CLOSED')
          problems.push('[actions] 승인 전인데 선거가 끝났어요');
        await shot(page, `admin-${label}-04l-quorum-short`);
      } else {
        await progress.getByText('승인을 기다리는 요청이 이미 있어요.').waitFor();
        await shot(page, `admin-${label}-04l-quorum-short`);
        await waiting.getByRole('button', { name: '요청 거두기' }).click();
        await dialog.getByRole('button', { name: '요청 거두기' }).click();
        await waiting.getByText('거둠').waitFor();
      }
    }
    await go(page, '/admin/elections/e-low/tally');
    await page.getByRole('heading', { name: '개표 기준에 못 미쳤어요' }).waitFor();
    await page.getByText('개표 기준에 못 미쳐서 표를 열 수 없어요.').waitFor();
    await shot(page, `admin-${label}-05b-tally-quorum-short`);

    // 기명투표의 개표: 위원 단계가 없고, 판정과 사람별 선택을 본다. 좁은 화면에서는 공표까지 한다.
    await go(page, '/admin/elections/e-open-done/tally');
    await page
      .getByRole('heading', { name: wide ? '결과를 공표할 수 있어요' : '결과를 공표할 수 있어요' })
      .waitFor();
    await page.getByText('가결', { exact: true }).waitFor();
    if (await page.getByText('개표 위원의 부분 복호화').count())
      problems.push('[open] 기명투표인데 개표 위원 단계가 보여요');
    await page.getByRole('button', { name: '사람별 선택 보기' }).click();
    await dialog.getByRole('button', { name: '보기' }).click();
    await page.getByRole('cell', { name: '강산들' }).waitFor();
    await shot(page, `admin-${label}-05c-tally-open`);
    if (!wide) {
      await page.getByRole('button', { name: '결과 공표' }).click();
      await dialog.getByText('공표하면 누구나 결과를 볼 수 있고').waitFor();
      await shot(page, `admin-${label}-05d-publish-confirm`, { full: false });
      await dialog.getByRole('button', { name: '공표하기' }).click();
      await page.getByRole('heading', { name: '결과를 공표했어요' }).waitFor();
      if (backends.elections.get('e-open-done').status !== 'PUBLISHED')
        problems.push('[tally] 공표가 서버에 들어가지 않았어요');
      backends.elections.get('e-open-done').status = 'TALLIED';
    }
    // ── 명부 없는 선거: 새 선거의 설정, 참여자 살펴보기와 무효 처리, 개표와 결과 ──
    {
      const petition = backends.elections.get('e-petition');
      await go(page, '/admin/elections/new');
      await page.getByText('투표 규칙을 정해 주세요').waitFor();
      await page.getByRole('radio', { name: '로그인한 모든 사용자' }).click();
      await page.getByText('학번이 인증된 학부생 계정만 로그인할 수 있어요.').first().waitFor();
      if (await page.getByLabel('명단 버전').count())
        problems.push('[open-electorate] 명부 없는 선거인데 명단을 고르게 해요');
      await page.getByLabel('선거 이름').fill('학생회칙 전부개정안 학생 총투표');
      await page.getByRole('button', { name: '초안 만들기' }).click();
      await page
        .getByText(/전체 학생 수를/)
        .first()
        .waitFor();
      await page.getByLabel('전체 학생 수', { exact: true }).fill('1820');
      await page.getByLabel('전체 학생 수의 출처').fill('2027년 1학기 학사 통계의 재학생 수');
      await page.getByLabel('전체 학생 수', { exact: true }).scrollIntoViewIfNeeded();
      await shot(page, `admin-${label}-05ax-open-electorate-form`);

      // 진행 현황: 선거인 명부와 수동 승인 대신 참여자가 보인다
      const viewsBefore = backends.log.filter((c) =>
        /^\/v1\/elections\/e-petition\/participants(\?|$)/.test(c.path),
      ).length;
      await go(page, '/admin/elections/e-petition');
      const people = section('참여자');
      await people.getByRole('button', { name: '참여자 보기' }).waitFor();
      for (const hidden of ['선거인 명부', '수동 승인', '참여 현황'])
        if (await page.getByRole('heading', { name: hidden, exact: true }).count())
          problems.push(`[open-electorate] 명부 없는 선거인데 "${hidden}"이 보여요`);
      if (
        backends.log.filter((c) => /^\/v1\/elections\/e-petition\/participants(\?|$)/.test(c.path))
          .length !== viewsBefore
      )
        problems.push('[open-electorate] 누르기 전에 참여자를 불러왔어요');
      await people.getByRole('button', { name: '참여자 보기' }).click();
      await people.getByText('1,230명', { exact: true }).first().waitFor();
      if (await people.getByText(/^2022\d{4}$/).count())
        problems.push('[open-electorate] 참여자의 학번이 가려지지 않았어요');
      if (wide) {
        // 한 사람씩 골라 무효로 처리한다. 이유가 없으면 처리할 수 없다.
        const before = petition.participants.filter((x) => x.invalid).length;
        const first = petition.participants.filter((x) => !x.invalid).slice(0, 2);
        for (const x of first) await people.getByLabel(`${x.name} 고르기`).first().check();
        await people.getByRole('button', { name: /^고른 2명 무효 처리$/ }).click();
        const submit = people.getByRole('button', { name: '무효 처리', exact: true });
        if (!(await submit.isDisabled()))
          problems.push('[open-electorate] 이유 없이 무효로 처리할 수 있어요');
        await people.getByLabel('무효로 처리하는 이유').fill('휴학 중인 것으로 확인했어요.');
        await shot(page, `admin-${label}-05bx-participants-marking`);
        await submit.click();
        await dialog.getByText(/유효 참여 수에서 빠져요/).waitFor();
        await dialog.getByRole('button', { name: '무효 처리' }).click();
        await people.getByText(/2명을 바꿨어요/).waitFor();
        if (petition.participants.filter((x) => x.invalid).length !== before + 2)
          problems.push('[open-electorate] 무효 처리가 서버에 들어가지 않았어요');
        await shot(page, `admin-${label}-05cx-participants-marked`);
      } else {
        // 명단과 대조해서 명단에 없는 사람을 한꺼번에 무효로 처리한다
        await people.getByRole('button', { name: '명단과 대조하기' }).click();
        await people.getByLabel('대조할 명단').selectOption('gv3');
        await people.getByRole('button', { name: '대조하기', exact: true }).click();
        await people.getByText(/없는 사람은 41명이에요/).waitFor();
        await people.getByLabel('무효로 처리하는 이유').fill('재학생 명단에 없어요.');
        await shot(page, `admin-${label}-05bx-participants-compare`);
        await people.getByRole('button', { name: /^명단에 없는 \d+명 무효 처리$/ }).click();
        await dialog.getByRole('button', { name: '무효 처리' }).click();
        await people.getByText(/명을 바꿨어요/).waitFor();
        const marks = backends.access.audit.filter((a) => a.action === 'participants.mark_invalid');
        const detail = JSON.stringify(marks[marks.length - 1]?.detail ?? null);
        if (/재학생|20\d{6}/.test(detail))
          problems.push(`[open-electorate] 감사 기록에 사유나 학번이 들어갔어요: ${detail}`);
        await people.getByRole('radio', { name: '무효 처리' }).click();
        await people.getByText('재학생 명단에 없어요.').first().waitFor();
        await shot(page, `admin-${label}-05cx-participants-marked`);
      }
      // 개표 화면: 무효 처리한 사람의 표가 결과를 바꿀 수 있는 범위인지 알린다
      await go(page, '/admin/elections/e-petition/tally');
      const impact = section('참여와 무효 처리');
      await impact.getByText('유효 참여', { exact: true }).waitFor();
      if (wide) await impact.getByText(/가장 불리하게 가정해도 결과는 바뀌지 않아요/).waitFor();
      else await impact.getByText(/결과를 바꿀 수 있는 범위예요/).waitFor();
      await shot(page, `admin-${label}-05dx-tally-open-electorate`);
      // 공표한 결과: 숫자만 보이고 이름은 없다
      petition.status = 'PUBLISHED';
      await go(page, '/elections/e-petition/result');
      await page.getByText('무효 처리', { exact: true }).waitFor();
      await page.getByText('전체 학생', { exact: true }).waitFor();
      if (!wide) await page.getByText(/결과를 바꿀 수 있는 범위예요/).waitFor();
      if (await page.getByText(petition.participants[7].name).count())
        problems.push('[open-electorate] 공개 결과에 참여자 이름이 보여요');
      await shot(page, `admin-${label}-05ex-result-open-electorate`);
      await go(page, '/elections/e-petition');
      await page.getByText('로그인한 모든 사용자').first().waitFor();
      await shot(page, `admin-${label}-05fx-detail-open-electorate`);
      petition.status = 'TALLIED';
    }
    // 공표한 비밀투표의 개표 기록과 취소한 선거
    await go(page, '/admin/elections/e-c15/tally');
    await page.getByRole('heading', { name: '결과를 공표했어요' }).waitFor();
    await page.getByText('김하늘 당선').waitFor();
    await shot(page, `admin-${label}-05e-tally-published`);
    await go(page, '/admin/elections/e-cancel');
    await page.getByRole('heading', { name: '취소된 선거예요' }).waitFor();
    await shot(page, `admin-${label}-04m-cancelled`);
    await go(page, '/admin/approvals');
    await page.getByRole('heading', { name: '수동 승인' }).waitFor();
    await page.getByText('윤새봄').waitFor();
    // 모든 선거에서 다른 관리자의 승인을 기다리는 일이 함께 모인다
    await page.getByRole('heading', { name: '다른 관리자의 승인이 필요한 일' }).waitFor();
    await shot(page, `admin-${label}-06-approvals`);
    if (label === '1280') {
      const ext = backends.elections.get('e-ext');
      const row = page
        .getByRole('listitem')
        .filter({ hasText: '투표 기간 연장' })
        .filter({ hasText: '제16대 S하우스장 선거' });
      await row.getByRole('button', { name: '승인', exact: true }).click();
      await row.getByText('내가 승인하면 필요한 수가 차서 바로 실행돼요.').waitFor();
      await row.getByRole('button', { name: '승인하기' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText('승인하면 투표 기간 연장 요청이 바로 실행되고').waitFor();
      await shot(page, `admin-${label}-06a-action-approving`, { full: false });
      await dialog.getByRole('button', { name: '승인하기' }).click();
      await row.getByText('실행됨').waitFor();
      if (ext.extensions.length !== 2) problems.push('[actions] 승인했는데 연장되지 않았어요');
      // 내가 낸 요청은 승인할 수 없다
      const mine = page.getByRole('listitem').filter({ hasText: '참여 현황 열람' });
      await mine.getByText('내가 낸 요청이에요.').waitFor();
      if (await mine.getByRole('button', { name: '승인', exact: true }).count())
        problems.push('[actions] 내가 낸 요청을 스스로 승인할 수 있어요');
    }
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
    if (marks !== 42) problems.push(`[access ${label}] 역할 비교표의 표시 수가 달라요: ${marks}`);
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
      await revoke.click();
      await page
        .getByRole('dialog')
        .getByText('도라지님의 선거 관리자 권한을 회수할까요?')
        .waitFor();
      await shot(page, `admin-${label}-07c2-access-revoke-confirm`, { full: false });
      await page.getByRole('dialog').getByRole('button', { name: '회수하기' }).click();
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
      await revoke.click();
      await page.getByRole('dialog').getByText('나목련 님의 관리자 권한을 회수할까요?').waitFor();
      await page.getByRole('dialog').getByRole('button', { name: '회수하기' }).click();
      await revoke.waitFor({ state: 'detached' });
      // 확인된 단체가 이름을 바꾸면 표시가 떨어진다고 미리 알려 준다
      await page.getByRole('button', { name: '하우스연합회 이름 바꾸기' }).click();
      const newName = page.getByLabel('하우스연합회 새 이름');
      await newName.fill('가');
      await page.getByText('단체 이름을 2자 이상 적어 주세요.').waitFor();
      await newName.fill('하우스 연합회');
      await page.getByText(/이름을 바꾸면 확인 표시가 떨어져요/).waitFor();
      await shot(page, `admin-${label}-08b-orgs-rename`);
      await page.getByRole('button', { name: '이름 저장' }).click();
      await page.getByRole('dialog').getByText('단체 이름을 바꿀까요?').waitFor();
      await shot(page, `admin-${label}-08c-orgs-rename-confirm`, { full: false });
      await page.getByRole('dialog').getByRole('button', { name: '이름 바꾸기' }).click();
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

  // ── 공개 범위: 설정, 관리 화면, 볼 수 없는 사람에게 보이는 화면 (390, 1280) ──
  for (const [label, width, height] of [
    ['390', 390, 844],
    ['1280', 1280, 1040],
  ]) {
    await visibilityScenario({
      open,
      go,
      shot,
      problems,
      backends,
      label,
      width,
      height,
      web: WEB,
    });
  }

  // ── 확정 승인, 강제 개표, 참여 현황의 때, 투표 주소, 닫힌 이의신청 (390, 1280) ──
  for (const [label, width, height] of [
    ['390', 390, 844],
    ['1280', 1280, 1040],
  ]) {
    await lifecycleScenario({
      open,
      go,
      shot,
      problems,
      backends,
      label,
      width,
      height,
      web: WEB,
    });
  }

  // ── 단체 없이 만드는 투표 (390, 1280) ──
  for (const [label, width, height] of [
    ['390', 390, 844],
    ['1280', 1280, 1040],
  ]) {
    await personalScenario({ open, go, shot, problems, backends, label, width, height });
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
