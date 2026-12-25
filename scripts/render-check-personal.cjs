// render-check 의 단체 없이 만드는 투표 부분: 단체가 없는 사람의 선거 설정, 초안 고치기, 만든 사람의 이름이 붙은 선거 안내.
// 흉내 낸 응답의 모양은 gpyo-api 의 POST /me/elections 와 같다.

const DRAFT = 'e-mine-draft';
const LIVE = 'e-mine';
const TITLE = '축제 이름 정하기';

/** POST /me/elections: 명부 없는 선거만 받고, 만든 사람에게 개인 공간이 생긴다. 다른 요청이면 undefined. */
function personalApi({ method, path, body, access, created }) {
  if (path !== '/me/elections' || method !== 'POST') return undefined;
  if (body.electorateMode !== 'OPEN')
    return [
      400,
      {
        code: 'PERSONAL_OPEN_ONLY',
        message:
          '단체 없이 만드는 투표는 로그인한 모든 사용자가 참여하는 방식만 됩니다. 선거인 명부로 하려면 단체를 골라 주세요.',
      },
    ];
  created.push(body);
  access.personalSpace = true;
  return [201, { id: DRAFT, status: 'DRAFT' }];
}

async function personalScenario({ open, go, shot, problems, backends, label, width, height }) {
  const bad = (msg) => problems.push(`[personal] ${label}: ${msg}`);
  const name = (n) => `personal-${label}-${n}`;
  const { access, elections, created, log } = backends;
  const posts = (path) => log.filter((c) => c.method === 'POST' && c.path === `/v1${path}`).length;
  const { context, page } = await open({ width, height });
  const mode = page.getByRole('radiogroup', { name: '투표할 수 있는 사람', exact: true });
  const org = page.getByRole('combobox', { name: '단체', exact: true });
  const submit = page.getByRole('button', { name: '초안 만들기' });
  const personalNote = page.getByText(/단체 이름 대신 만든 사람의 이름이 보여요/);
  const fill = async () => {
    await page.getByLabel('선거 이름').fill(TITLE);
    await page.getByLabel('전체 학생 수', { exact: true }).fill('1320');
    await page.getByLabel('전체 학생 수의 출처').fill('2026년 1학기 재학생 수');
    await page.getByLabel('후보 (한 줄에 하나, 기호순)').fill('한마당\n어울림');
  };

  // ── 단체가 없는 사람: 바로 만들 수 있다 ──
  access.mine = [];
  access.noElections = true;
  await go(page, '/');
  await page.getByRole('link', { name: '투표 만들기' }).last().click();
  await page.getByRole('heading', { name: '투표 규칙을 정해 주세요' }).waitFor();
  await personalNote.waitFor();
  if ((await org.inputValue()) !== 'none') bad('단체 없이 만들기가 골라져 있지 않아요');
  await submit.click();
  await page.getByRole('alert').first().waitFor();
  if (await page.getByRole('alert').filter({ hasText: '단체' }).count())
    bad('단체가 없다고 막아요');
  // 명부를 고르면 단체가 필요하다고 알리고, 만들러 갈 수 있다
  await mode.getByRole('radio', { name: '선거인 명부' }).click();
  await page.getByText(/선거인 명부로 투표를 받으려면 단체가 필요해요. 단체 없이/).waitFor();
  if ((await page.getByRole('link', { name: '단체 만들기' }).getAttribute('href')) !== '/orgs/new')
    bad('단체 만들기 링크가 없어요');
  await submit.click();
  await page.getByRole('alert').filter({ hasText: '단체를 먼저 만들어 주세요' }).waitFor();
  await shot(page, name('01-form-roster-needs-org'));
  await mode.getByRole('radio', { name: '로그인한 모든 사용자' }).click();
  await fill();
  await shot(page, name('02-form-no-org'));
  const before = posts('/me/elections');
  await submit.click();
  await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
  const sent = created.pop();
  if (posts('/me/elections') !== before + 1 || sent?.electorateMode !== 'OPEN')
    bad('단체 없이 만드는 요청이 가지 않았어요');
  if (width > 1000) await page.getByText('내 투표 관리', { exact: true }).first().waitFor();
  await page.getByText(/투표를 만든 사람은 여기에 나오지 않아도/).waitFor();
  await shot(page, name('03-admin-draft'));

  // 초안 고치기: 명부로 바꿀 수 없다
  await go(page, `/admin/elections/${DRAFT}/edit`);
  await page.getByText(/단체 없이 만든 투표라서 선거인 명부로 바꿀 수 없어요/).waitFor();
  if (await mode.count()) bad('단체 없이 만든 초안을 명부 방식으로 바꿀 수 있어요');
  if (await org.count()) bad('초안을 고치는데 단체를 고르라고 해요');
  await shot(page, name('04-edit'));

  // 만든 사람의 목록에는 나온다
  access.noElections = false;
  elections.get(DRAFT).unlisted = false;
  elections.get(LIVE).unlisted = false;
  await go(page, '/admin/elections');
  await page.getByText(elections.get(LIVE).title).first().waitFor();
  await go(page, '/');
  await page.getByRole('link', { name: '관리', exact: true }).waitFor();
  const card = page.getByText('김지스트님이 개인으로 만든 투표').first();
  await card.scrollIntoViewIfNeeded();
  await shot(page, name('05-home'));
  elections.get(DRAFT).unlisted = true;
  elections.get(LIVE).unlisted = true;

  // 선거 안내의 머리: 만든 사람의 이름이 나오고 확인 표시는 없다
  await go(page, `/elections/${LIVE}`);
  await page.getByText('김지스트님이 개인으로 만든 투표', { exact: true }).waitFor();
  if (await page.getByRole('img', { name: '확인된 단체' }).count())
    bad('개인이 만든 투표에 확인 표시가 붙었어요');
  await shot(page, name('06-detail'));

  // 마감한 뒤의 참여자 확인: 대조할 단체 명단이 없다
  elections.get(LIVE).status = 'TALLIED';
  await go(page, `/admin/elections/${LIVE}`);
  await page.getByRole('heading', { name: '참여자', exact: false }).first().waitFor();
  await page.waitForLoadState('networkidle');
  if (await page.getByRole('button', { name: '명단과 대조하기' }).count())
    bad('대조할 단체 명단이 없는데 명단과 대조하라고 해요');
  elections.get(LIVE).status = 'OPEN';

  // ── 단체가 있는 사람: 단체가 골라져 있고, 단체 없이도 만들 수 있다 ──
  access.reset();
  await go(page, '/admin/elections/new');
  await mode.waitFor();
  if (await org.count()) bad('단체가 하나이고 명부 방식인데 단체를 고르라고 해요');
  await mode.getByRole('radio', { name: '로그인한 모든 사용자' }).click();
  const options = await org.locator('option').allTextContents();
  if (options.join() !== '단체 없이 만들기,하우스연합회') bad(`단체 선택지: ${options.join()}`);
  if ((await org.inputValue()) !== 'org1') bad('단체가 골라져 있지 않아요');
  await org.selectOption('none');
  await personalNote.waitFor();
  await fill();
  await shot(page, name('07-form-with-org'));
  const again = posts('/me/elections');
  await submit.click();
  await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
  if (posts('/me/elections') !== again + 1) bad('단체 없이 만들기를 골랐는데 단체로 만들었어요');
  created.pop();
  access.reset();
  await context.close();
}

module.exports = { personalApi, personalScenario };
