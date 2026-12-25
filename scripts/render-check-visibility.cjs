// render-check 의 공개 범위 부분: 선거 설정의 "공개 범위", 관리 화면의 요약과 바꾸기, 볼 수 없는 사람에게 보이는 화면.
// 흉내 낸 응답의 모양은 gpyo-api 의 elections/visibility.ts, auth/access.guard.ts 와 같다.

/**
 * 선거의 공개 범위 밖에서 온 요청이면 돌려줄 응답, 볼 수 있으면 null.
 * 선거인과 관리자에게만 공개한 선거는 없는 선거와 똑같이 404 로 답한다(있는지조차 알리지 않는다).
 */
function visibilityGate(e, auth) {
  if (!e || e.visibility === 'PUBLIC') return null;
  if (e.visibility === 'MEMBERS')
    return auth
      ? null
      : [
          401,
          {
            code: 'UNAUTHORIZED',
            message: '로그인한 사용자에게만 공개된 선거입니다. 로그인해 주세요.',
          },
        ];
  const inside = auth && (e.eligible || e.trusteeIndex !== null || e.canManage);
  return inside ? null : [404, { code: 'NOT_FOUND', message: '선거를 찾을 수 없습니다.' }];
}

const CLUB = '사진 동아리 회장 선거';

async function visibilityScenario({
  open,
  go,
  shot,
  problems,
  backends,
  label,
  width,
  height,
  web,
}) {
  const bad = (msg) => problems.push(`[visibility] ${label}: ${msg}`);
  const club = backends.elections.get('e-club');
  const name = (n) => `visibility-${label}-${n}`;
  /** 볼 수 없는 화면에 선거 이름이 새지 않았는지 */
  const noTitle = async (page, where) => {
    if (await page.getByText(CLUB).count()) bad(`${where}: 볼 수 없는 선거의 이름이 보여요`);
  };

  // ── 로그인한 관리자 ──
  {
    const { context, page } = await open({ width, height });
    // 선거 설정: 세 가지 범위와, 좁힐 때 알리는 말
    await go(page, '/admin/elections/new');
    const group = page.getByRole('radiogroup', { name: '공개 범위', exact: true });
    await group.waitFor();
    const labels = await group
      .getByRole('radio')
      .evaluateAll((els) =>
        els.map(
          (el) =>
            `${el.getAttribute('aria-checked')}:${el.querySelector('[data-choice]')?.textContent}`,
        ),
      );
    if (labels.join() !== 'true:주소를 아는 누구나,false:로그인한 사용자,false:선거인과 관리자만')
      bad(`선택지나 기본값이 달라요: ${labels.join()}`);
    await group.getByRole('radio', { name: /^선거인과 관리자만/ }).click();
    await page.getByText(/선거인이 아닌 사람은 결과가 맞는지 스스로 확인할 수 없어요/).waitFor();
    await page.getByText(/주소를 알게 된 사람에게까지 숨겨지지는 않아요/).waitFor();
    await group.scrollIntoViewIfNeeded();
    await shot(page, name('01-form'));
    // 고른 범위가 초안에 그대로 실린다
    await page.getByLabel('선거 이름').fill('제16대 I하우스장 선거');
    await page.getByLabel('후보 (한 줄에 하나, 기호순)').fill('나목련\n도라지');
    await page.getByLabel('명단 버전').selectOption('gv3');
    await page.getByRole('button', { name: '초안 만들기' }).click();
    await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
    const sent = backends.created.pop();
    if (sent?.visibility !== 'ELECTORATE') bad(`초안에 실린 공개 범위: ${sent?.visibility}`);

    // 관리 화면의 요약과 바꾸기
    await go(page, '/admin/elections/e-club');
    const card = page.getByRole('region', { name: '공개 범위', exact: true });
    await card.waitFor();
    await card.getByText('선거인과 관리자만', { exact: true }).waitFor();
    await card.scrollIntoViewIfNeeded();
    await shot(page, name('02-admin-summary'));
    await card.getByRole('button', { name: '공개 범위 바꾸기' }).click();
    const dialog = page.getByRole('dialog', { name: '공개 범위를 바꿀까요?' });
    const confirm = dialog.getByRole('button', { name: '바꾸기' });
    if (!(await confirm.isDisabled())) bad('범위를 바꾸지 않았는데 바꾸기가 눌려요');
    await dialog.getByRole('radio', { name: /^로그인한 사용자/ }).click();
    await dialog.getByText(/더 많은 사람이/).waitFor();
    await shot(page, name('03-admin-change'), { full: false });
    await confirm.click();
    await page.getByText('공개 범위를 바꿨어요.').waitFor();
    await card.getByText('로그인한 사용자', { exact: true }).waitFor();
    if (club.visibility !== 'MEMBERS') bad('바꾼 범위가 서버에 가지 않았어요');
    const logged = backends.access.audit.findLast((x) => x.action === 'election.visibility');
    if (!logged || logged.detail.from !== 'ELECTORATE' || logged.detail.to !== 'MEMBERS')
      bad('공개 범위를 바꾼 감사 기록이 없어요');
    if (/title|name/.test(JSON.stringify(logged?.detail))) bad('감사 기록에 이름이 들어 있어요');
    club.visibility = 'ELECTORATE';

    // 선거인이 보는 선거 안내와 투표율: 범위를 알려 주고, 링크를 나눌 때 누가 볼 수 있는지 적는다
    await go(page, '/elections/e-club');
    await page.getByRole('heading', { name: CLUB }).waitFor();
    await page.getByText('선거인과 관리자만', { exact: true }).waitFor();
    await shot(page, name('04-detail-elector'));
    await go(page, '/elections/e-club/turnout');
    await page.getByText(/선거인만 열 수 있는 페이지예요/).waitFor();
    await shot(page, name('05-turnout-share-note'));

    // 선거인도 관리자도 아닌 사람: 없는 선거와 같은 응답을 받는다. 이름은 화면에 없다.
    club.eligible = false;
    club.canManage = false;
    await go(page, '/elections/e-club');
    await page.getByText('선거를 찾을 수 없어요').waitFor();
    await page.getByText(/이 선거는 선거인에게만 공개돼요/).waitFor();
    await noTitle(page, '선거 안내');
    await shot(page, name('06-detail-not-elector'));
    await go(page, '/elections/e-club/turnout');
    await page.getByText('볼 수 없는 페이지예요').waitFor();
    await noTitle(page, '투표율');
    if (await page.getByRole('link', { name: '로그인하기' }).count())
      bad('로그인한 사람에게 로그인하라고 해요');
    await shot(page, name('07-turnout-not-elector'));
    await go(page, '/elections/e-club/not-eligible');
    await page.getByText(/명부에 넣어 달라는 신청을 받지 않아요/).waitFor();
    await noTitle(page, '명부 신청');
    await shot(page, name('08-request-not-elector'));
    club.eligible = true;
    club.canManage = true;
    await context.close();
  }

  // ── 로그인하지 않은 사람 ──
  {
    const { context, page } = await open({ width, height, signedIn: false });
    // 선거 안내는 로그인이 있어야 열린다. 로그인 화면으로 가고, 로그인하면 돌아올 주소를 들고 간다.
    await go(page, '/elections/e-club');
    await page.waitForURL((u) => u.pathname === '/' && u.searchParams.has('next'));
    if (!new URL(page.url()).searchParams.get('next')?.includes('/elections/e-club'))
      bad('로그인한 뒤 돌아올 주소가 없어요');
    await noTitle(page, '로그인 화면');
    await shot(page, name('09-detail-anonymous'));
    // 선거인에게만 공개한 선거의 투표율: 없는 페이지와 가릴 수 없다. 선거인이면 로그인해 보라고 한다.
    await go(page, '/elections/e-club/turnout');
    await page.getByText('볼 수 없는 페이지예요').waitFor();
    await page.getByText(/선거인이라면 로그인하고 다시 확인해 주세요/).waitFor();
    await noTitle(page, '투표율');
    await shot(page, name('10-turnout-anonymous-electorate'));
    const login = page.getByRole('link', { name: '로그인하기' });
    if (
      !(await login.getAttribute('href'))?.includes(encodeURIComponent('/elections/e-club/turnout'))
    )
      bad('로그인하기가 돌아올 주소를 들고 가지 않아요');
    // 로그인한 사용자에게만 공개한 선거의 투표율: 로그인하면 볼 수 있다고 알린다
    await go(page, '/elections/e-members/turnout');
    await page.getByText('로그인이 필요해요').waitFor();
    await page.getByText(/로그인한 사용자에게만 공개된 페이지예요/).waitFor();
    await shot(page, name('11-turnout-anonymous-members'));
    await context.close();
  }
  void web;
}

module.exports = { visibilityGate, visibilityScenario };
