// render-check 의 명단 부분: 이름 바꾸기, 삭제, 양식 고르기, 학번 가리기.
// 흉내 낸 응답의 모양은 gpyo-api 의 rosters/group-admin.controller.ts, rosters/templates.ts 와 같다.

/** 호실배정표를 엑셀에서 복사한 글. 이름과 학번은 지어낸 것이다. */
const HOUSING_TEXT = [
  ['동', '호실', '인실', 'G/I/S/T', '거주현황', '', '', '', '제한'],
  ['A동', 'G315호', '2인실', 'G', '김지스트(20245001)', '나목련(20245002)', '', '', '사용가능'],
  ['A동', 'G316호', '2인실', 'G', '', '', '', '', '사용가능'],
  ['B동', 'T402호', '2인실', 'T', '도라지(20245003)', '박바다 20245004', '', '', '사용가능'],
  ['C동', '102-1호', '2인실', '', '정첨단(20225005)', '', '', '', '사용가능'],
]
  .map((r) => r.join('\t'))
  .join('\n');

/**
 * 가짜 gpyo-api 의 명단 관리 부분. group 은 본 스크립트의 명단(g1, 메일이 있다)이고,
 * 여기서 메일이 없는 명단 하나(g2)를 더 둔다. 표의 두 모양(메일 열이 있을 때와 없을 때)을 모두 찍기 위해서다.
 */
function rosterBackend({ group, iso, record }) {
  const initial = { name: group.name };
  const fresh = () => ({
    id: 'g2',
    orgId: 'org1',
    name: '2026-1 신입생',
    latestVersion: 1,
  });
  const state = { extra: [fresh()], blocked: false, deleted: [] };
  const freshmen = [
    ['20265001', '강새내', 'G'],
    ['20265002', '윤새길', 'I'],
    ['20265003', '임새봄', null],
  ].map(([studentId, name, category]) => ({ studentId, name, email: null, category }));
  const blocking = [
    { id: 'e-i16', title: '제16대 I하우스장 선거', status: 'DRAFT', reason: 'DRAFT' },
    { id: 'e-g16', title: '제16대 G하우스장 선거', status: 'OPEN', reason: 'IN_PROGRESS' },
  ];
  const all = () => [group, ...state.extra];

  function api(method, path, body, query) {
    let r;
    if (path === '/orgs/org1/groups' && method === 'GET') return [200, all()];
    if ((r = path.match(/^\/groups\/([^/]+)$/)) && method === 'PATCH') {
      const g = all().find((x) => x.id === r[1]);
      if (!g) return [404, { code: 'NOT_FOUND', message: '명단을 찾을 수 없습니다.' }];
      const name = String(body.name ?? '')
        .trim()
        .replace(/\s+/g, ' ');
      if (all().some((x) => x.id !== g.id && x.name === name))
        return [409, { code: 'GROUP_EXISTS', message: '같은 이름의 명단이 이미 있습니다.' }];
      g.name = name;
      // 감사 로그에는 명단 이름을 적지 않는다
      record('group.rename', 'GROUP', g.id, { orgId: 'org1' });
      return [200, g];
    }
    if ((r = path.match(/^\/groups\/([^/]+)$/)) && method === 'DELETE') {
      const g = state.extra.find((x) => x.id === r[1]);
      if (!g) return [404, { code: 'NOT_FOUND', message: '명단을 찾을 수 없습니다.' }];
      if (state.blocked)
        return [
          409,
          {
            elections: blocking,
            code: 'ROSTER_IN_USE',
            message:
              '이 명단을 쓰는 선거가 있어 삭제할 수 없습니다: 「제16대 I하우스장 선거」, 「제16대 G하우스장 선거」. 초안은 다른 명단을 쓰도록 바꾸고, 진행 중인 선거는 결과를 공표한 뒤에 다시 시도해 주세요.',
          },
        ];
      const dry = query.get('dryRun') === 'true';
      const out = {
        id: g.id,
        deleted: !dry,
        versions: 1,
        memberCount: 312,
        memberRows: 312,
        detachedElections: 1,
        revokedGrants: 0,
      };
      if (!dry) {
        state.extra = state.extra.filter((x) => x.id !== g.id);
        state.deleted.push(g.id);
        record('group.delete', 'GROUP', g.id, {
          orgId: 'org1',
          versions: 1,
          memberRows: 312,
          versionIds: ['gv2-1'],
          detachedElectionIds: ['e-c15'],
          revokedGrants: 0,
        });
      }
      return [200, out];
    }
    if (path === '/groups/g2/versions' && method === 'GET')
      return state.extra.length
        ? [
            200,
            [
              {
                id: 'gv2-1',
                version: 1,
                source: 'UPLOAD',
                fileName: '신입생.csv',
                memberCount: 312,
                contentHash: 'f'.repeat(64),
                summary: '+312, −0',
                createdAt: iso(-48),
              },
            ],
          ]
        : [404, { code: 'NOT_FOUND', message: '명단을 찾을 수 없습니다.' }];
    if (/^\/groups\/g2\/versions\/\d+\/members/.test(path)) {
      // 검색어는 서버가 받아 명단 전체에서 찾는다
      const q = query?.get('q') ?? '';
      const found = q
        ? freshmen.filter((p) => p.studentId.includes(q) || p.name.includes(q))
        : freshmen;
      return [200, { items: found, total: q ? found.length : 312, page: 1, pageSize: 100 }];
    }
    if (path === '/groups/g2/versions' && method === 'POST') {
      // 호실배정표를 붙여 넣으면 글 그대로 오고, 양식은 housing 이다
      if (typeof body.text !== 'string' || body.template !== 'housing')
        return [400, { code: 'ROSTER_HEADER_NOT_FOUND', message: '머리글을 찾을 수 없습니다.' }];
      return [
        201,
        {
          version: null,
          versionId: null,
          memberCount: 4,
          summary: '+4, −312',
          changes: { added: 4, removed: 312, changed: 0, emailCleared: 0 },
          contentHash: 'ab'.repeat(32),
          rejected: [
            {
              row: 4,
              label: 'B동 T402호',
              reason: 'INVALID_RESIDENT',
              message:
                "B동 T402호: 거주자 칸을 읽을 수 없습니다. '이름(학번)' 형식인지 확인해 주세요.",
            },
          ],
          template: 'housing',
          detected: 'housing',
          rooms: 4,
          categories: [
            { category: 'C', count: 1 },
            { category: 'G', count: 2 },
            { category: 'T', count: 1 },
          ],
        },
      ];
    }
    return null;
  }

  return {
    api,
    state,
    reset() {
      group.name = initial.name;
      state.extra = [fresh()];
      state.blocked = false;
      state.deleted = [];
    },
  };
}

/** 명단 화면: 학번 가리기, 이름 바꾸기, 메일이 없는 명단, 호실배정표 미리 보기, 막힌 삭제, 삭제 */
async function rosterScenario({ page, go, shot, problems, backends, label }) {
  const roster = backends.roster;
  const bad = (msg) => problems.push(`[roster] ${label}: ${msg}`);
  const calls = (method, path) =>
    backends.log.filter((c) => c.to === 'api' && c.method === method && c.path === path);

  await go(page, '/admin/roster');
  await page.getByRole('heading', { name: '2026-2 하우스 거주자', level: 1 }).waitFor();
  // 위치 표시에서 다른 명단으로 바꿀 수 있다
  const crumb = page.getByRole('navigation', { name: '명단 위치' }).getByLabel('명단 바꾸기');
  await crumb.selectOption({ label: '2026-1 신입생' });
  await page.getByRole('heading', { name: '2026-1 신입생', level: 1 }).waitFor();
  await shot(page, `roster-${label}-00-crumbs`);
  await crumb.selectOption({ label: '2026-2 하우스 거주자' });
  await page.getByRole('heading', { name: '2026-2 하우스 거주자', level: 1 }).waitFor();
  const table = page.getByRole('table');
  await table.getByRole('rowheader', { name: '20245001' }).waitFor();
  // 메일이 있는 명단: 메일 열이 보인다. 학번은 그대로 보이고, 가리기를 켜면 가려진다.
  if ((await table.getByRole('columnheader').allTextContents()).join() !== '학번,이름,메일,분류')
    bad('메일이 있는 명단인데 메일 열이 없어요');
  const mask = page.getByRole('switch', { name: '학번 가리기' });
  if ((await mask.getAttribute('aria-checked')) !== 'false')
    bad('학번 가리기가 처음부터 켜져 있어요');
  await mask.click();
  await table.getByRole('rowheader', { name: '2024 5•••' }).first().waitFor();
  if (await table.getByRole('rowheader', { name: '20245001' }).count())
    bad('가리기를 켰는데 학번이 그대로 보여요');
  // 가린 채로도 학번 전체로 찾을 수 있다
  await page.getByLabel('학번이나 이름 검색').fill('20245001');
  // 검색어는 잠깐 뒤에 서버로 보낸다
  await page.getByText(/^찾은 1명 중/).waitFor();
  if ((await table.getByRole('row').count()) !== 2) bad('가린 채로 학번 전체 검색이 안 돼요');
  await table.getByText('김지스트').waitFor();
  await shot(page, `roster-${label}-01-masked-search`);
  await page.getByLabel('학번이나 이름 검색').fill('');
  await mask.click();
  await table.getByRole('rowheader', { name: '20245001' }).waitFor();

  // 이름 바꾸기: 겹치는 이름은 저장할 수 없고, 바꾸면 제목과 목록이 따라 바뀐다
  await page.getByRole('button', { name: '2026-2 하우스 거주자 이름 바꾸기' }).click();
  const field = page.getByLabel('2026-2 하우스 거주자 새 이름');
  await field.fill(' 2026-1  신입생 ');
  await page.getByText('같은 이름의 명단이 이미 있어요.').waitFor();
  const save = page.getByRole('button', { name: '이름 저장' });
  if (!(await save.isDisabled())) bad('겹치는 이름인데 저장할 수 있어요');
  await field.fill('  2026-2 하우스  거주자 (정정) ');
  await shot(page, `roster-${label}-02-rename`);
  await save.click();
  await page.getByRole('heading', { name: '2026-2 하우스 거주자 (정정)', level: 1 }).waitFor();
  const patch = calls('PATCH', '/v1/groups/g1').pop();
  if (patch?.body?.name !== '2026-2 하우스 거주자 (정정)')
    bad(`이름을 다듬어 보내지 않았어요: ${JSON.stringify(patch?.body)}`);
  if (JSON.stringify(backends.access.audit).includes('정정'))
    bad('명단 이름이 감사 로그에 남았어요');
  await shot(page, `roster-${label}-02b-renamed`);

  // 메일이 없는 명단: 메일 열이 없다
  await page.getByRole('button', { name: /^2026-1 신입생/ }).click();
  await page.getByRole('heading', { name: '2026-1 신입생', level: 1 }).waitFor();
  await table.getByRole('rowheader', { name: '20265001' }).waitFor();
  if ((await table.getByRole('columnheader').allTextContents()).join() !== '학번,이름,분류')
    bad('메일이 없는 명단인데 메일 열이 보여요');
  await shot(page, `roster-${label}-03-no-email`);

  // 호실배정표를 붙여 넣는다: 자동으로 양식을 알아내고, 호실 수와 하우스별 인원, 빠진 칸의 호실을 보여 준다
  await page.getByRole('button', { name: '여러 줄 붙여넣기' }).click();
  const picker = page.getByRole('radiogroup', { name: '명단 양식' });
  if ((await picker.getByRole('radio', { checked: true }).textContent())?.includes('자동') !== true)
    bad('양식이 처음에 자동이 아니에요');
  await page.getByText('메일은 적지 않아도 돼요.').waitFor();
  await picker.getByRole('radio', { name: /하우스 거주자/ }).click();
  await page.getByText('동과 호실은 저장하지 않아요.').waitFor();
  await shot(page, `roster-${label}-04-template-picker`);
  await picker.getByRole('radio', { name: /자동으로 고르기/ }).click();
  await page.getByLabel('붙여 넣을 명단').fill(HOUSING_TEXT);
  await page.getByRole('button', { name: '미리 보기' }).click();
  await page.getByText('저장하면 이렇게 돼요').waitFor();
  await page.getByText("머리글을 보고 '하우스 거주자' 양식으로 읽었어요.").waitFor();
  await page.getByText('읽은 호실').waitFor();
  await page.getByText('C 1명, G 2명, T 1명').waitFor();
  await page.getByText('B동 T402호', { exact: true }).waitFor();
  if (!(await picker.getByRole('radio', { name: /하우스 거주자/ }).isChecked()))
    bad('알아낸 양식이 골라져 있지 않아요');
  const sent = calls('POST', '/v1/groups/g2/versions').pop();
  if (sent?.query !== 'dryRun=true' || sent?.body?.template !== 'housing' || sent?.body?.rows)
    bad(`호실배정표를 글 그대로 보내지 않았어요: ${sent?.query} ${Object.keys(sent?.body ?? {})}`);
  await shot(page, `roster-${label}-05-housing-preview`);
  await page.getByRole('button', { name: '취소' }).click();

  // 삭제가 막힌 경우: 어떤 선거 때문인지와 그 선거로 가는 링크
  roster.state.blocked = true;
  const remove = page.getByRole('button', { name: '2026-1 신입생 삭제' });
  await remove.click();
  await page.getByText('이 명단을 쓰는 선거가 있어서 지울 수 없어요.').waitFor();
  const links = await page
    .getByRole('alert')
    .getByRole('link')
    .evaluateAll((els) => els.map((a) => `${a.textContent}|${a.getAttribute('href')}`));
  if (
    links.join() !==
    '제16대 I하우스장 선거|/admin/elections/e-i16,제16대 G하우스장 선거|/admin/elections/e-g16'
  )
    bad(`막는 선거의 링크: ${links.join()}`);
  if (await page.getByRole('dialog').count()) bad('지울 수 없는데 확인 창이 떴어요');
  await shot(page, `roster-${label}-06-delete-blocked`);

  // 삭제: 몇 명인지와 되돌릴 수 없다는 것을 알리고, 이름을 그대로 적어야 버튼이 켜진다
  roster.state.blocked = false;
  await remove.click();
  const dialog = page.getByRole('dialog', { name: "'2026-1 신입생' 명단을 삭제할까요?" });
  await dialog.waitFor();
  await dialog.getByText('이 명단에는 312명이 있어요.').waitFor();
  await dialog.getByText('삭제하면 되돌릴 수 없어요.').waitFor();
  await dialog.getByText('끝난 선거 1개의 선거인 명부와 결과는 그대로 남아요.').waitFor();
  if (await page.getByRole('alert').count()) bad('다시 확인했는데 앞의 거부 안내가 남아 있어요');
  const confirm = dialog.getByRole('button', { name: '삭제', exact: true });
  const typing = dialog.getByLabel('삭제할 명단 이름');
  if (!(await confirm.isDisabled())) bad('이름을 적기 전에 삭제할 수 있어요');
  await typing.fill('2026-1 신입');
  if (!(await confirm.isDisabled())) bad('이름을 다 적기 전에 삭제할 수 있어요');
  await shot(page, `roster-${label}-07-delete-confirm`, { full: false });
  // 초점이 창 안에서만 돈다
  await typing.focus();
  await page.keyboard.press('Shift+Tab');
  if (!(await dialog.evaluate((el) => el.contains(document.activeElement))))
    bad('삭제 확인 창에서 초점이 밖으로 나갔어요');
  await typing.fill('2026-1 신입생');
  if (await confirm.isDisabled()) bad('이름을 그대로 적었는데 삭제할 수 없어요');
  await shot(page, `roster-${label}-07b-delete-ready`, { full: false });
  if (roster.state.deleted.length) bad('확인하기 전에 지워졌어요');
  await confirm.click();
  await page.getByText("'2026-1 신입생' 명단을 삭제했어요.").waitFor();
  await page.getByRole('heading', { name: '2026-2 하우스 거주자 (정정)', level: 1 }).waitFor();
  if (await page.getByRole('button', { name: /^2026-1 신입생/ }).count())
    bad('지운 명단이 목록에 남아 있어요');
  const deletes = calls('DELETE', '/v1/groups/g2').map((c) => c.query);
  if (deletes.slice(-3).join('|') !== 'dryRun=true|dryRun=true|')
    bad(`삭제는 확인(dryRun) 뒤에 한 번만 보내야 해요: ${deletes.join('|')}`);
  const audit = JSON.stringify(backends.access.audit.filter((a) => a.action === 'group.delete'));
  if (!audit.includes('"memberRows":312') || /신입생|2026500/.test(audit))
    bad(`삭제 기록에는 건수만 있어야 해요: ${audit}`);
  await shot(page, `roster-${label}-08-deleted`);
  roster.reset();
}

module.exports = { rosterBackend, rosterScenario };
