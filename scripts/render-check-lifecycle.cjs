// render-check 의 선거 진행 부분: 승인을 받아야 하는 확정, 개표 기준 미달 강제 개표, 투표가 끝난 뒤에만 보는 참여 현황,
// 투표 주소 복사, 선거가 끝나서 처리하지 않은 이의신청.
// 여기서 쓰는 선거는 이 장면에서만 만들고 지운다. 다른 장면의 선거와 승인 요청은 건드리지 않는다.

const FORCE_REASON =
  '연장을 모두 쓰고도 기준에 못 미쳤어요.\n운영위원회가 1월 14일 회의에서 개표하기로 정했어요.';

async function lifecycleScenario({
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
  const bad = (msg) => problems.push(`[lifecycle] ${label}: ${msg}`);
  const name = (n) => `lifecycle-${label}-${n}`;
  const { make, elections, actions, requests, access, iso: at } = backends;
  const made = [];
  const add = async (id, ...rest) => {
    const extra = rest.pop();
    made.push(id);
    return make(id, ...rest, { unlisted: true, ...extra });
  };
  const quorumRules = (e) => ({ ...e.rules, quorum: { enabled: true, turnoutPct: 50 } });
  const one = { countProposer: true };

  const draft = await add(
    'gap-draft',
    '봄 축제 운영위원장 선거',
    'DRAFT',
    at(20),
    at(32),
    ['강산들', '기권'],
    { electorate: 120, approvalRules: { ...one, FREEZE: 2 } },
  );
  const low = await add(
    'gap-low',
    '제17대 M하우스장 선거',
    'CLOSED',
    at(-40),
    at(-2),
    ['차오름', '이산들', '기권'],
    { electorate: 40, trusteeIndex: 2, approvalRules: { ...one, FORCE_TALLY: 2 } },
  );
  low.rules = quorumRules(low);
  for (let i = 0; i < 12; i++) {
    backends.castAs(low, i % 3 === 0 ? 1 : 0);
    low.issued.add(`voter-${i}`);
  }
  const late = await add(
    'gap-late',
    '제17대 S하우스장 선거',
    'OPEN',
    at(-3),
    at(9),
    ['문새벽', '기권'],
    { electorate: 90, votedBase: 20 },
  );
  late.rules = { ...late.rules, voterList: { enabled: true, whileOpen: false } };
  const ended = await add(
    'gap-ended',
    '제17대 I하우스장 선거',
    'CANCELLED',
    at(-9),
    at(-1),
    ['나목련', '기권'],
    { eligible: false, endedAt: at(-2), endedReason: '후보가 물러나서 선거를 취소해요.' },
  );
  const closedRequest = backends.reviewItem(
    'gap-rq',
    ended,
    { name: '남궁솔', studentId: '20235077', email: '20235077@gm.gist.ac.kr' },
    'NOT_ON_ROSTER',
    '이번 학기에 I하우스로 옮겼어요.',
    at(-5),
    { status: 'CLOSED', approvable: false, decidedAt: at(-2) },
  );
  requests.inbox.push(closedRequest);
  requests.mine.set(ended.id, { ...closedRequest });

  const { context, page } = await open({ width, height });
  const section = (title) =>
    page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
      .last();
  const dialog = page.getByRole('dialog');

  // ── 선거 설정: 새 승인 줄과 투표 중 참여 현황 ──
  await go(page, '/admin/elections/new');
  await page.getByText('투표 규칙을 정해 주세요').waitFor();
  const whileOpen = page.getByRole('switch', { name: '투표 중에도 보기' });
  if ((await whileOpen.getAttribute('aria-checked')) !== 'true')
    bad('투표 중에도 보기의 기본값이 켜짐이 아니에요');
  await whileOpen.click();
  await page.getByText('설정과 명부 확정', { exact: true }).waitFor();
  await page.getByText(/초안을 고칠 수 있는 사람이 이 수도 바꿀 수 있어요/).waitFor();
  await shot(page, name('01-form'));
  await page.getByLabel('선거 이름').fill('제17대 G하우스장 선거');
  await page.getByLabel('후보 (한 줄에 하나, 기호순)').fill('나목련\n도라지');
  await page.getByLabel('명단 버전').selectOption('gv3');
  await page.getByRole('button', { name: '초안 만들기' }).click();
  await page.getByRole('heading', { name: '위원을 지정하고 확정해 주세요' }).waitFor();
  const sent = backends.created.pop();
  if (sent?.rules.voterList.whileOpen !== false) bad('투표 중에도 보기를 껐는데 실리지 않았어요');
  if (sent?.approvalRules.FREEZE !== 1 || sent?.approvalRules.FORCE_TALLY !== 1)
    bad(`새 승인 규칙이 실리지 않았어요: ${JSON.stringify(sent?.approvalRules)}`);

  // ── 투표 주소 복사: 되는 브라우저, 막힌 브라우저 ──
  const address = `${web}/elections/gap-draft`;
  await page.evaluate(() => {
    window.copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t) => void window.copied.push(t) },
    });
  });
  // 초안을 만든 직후의 화면에도 있다
  await page.getByRole('button', { name: '투표 주소 복사' }).click();
  await page.getByText('투표 주소를 복사했어요.').waitFor();
  await shot(page, name('02-address-copied'), { full: false });
  const copied = await page.evaluate(() => window.copied);
  if (copied.join() !== `${web}/elections/e-i16`) bad(`복사한 주소가 달라요: ${copied}`);

  await go(page, '/admin/elections/gap-draft');
  await page.getByText(/아직 초안이라서 이 주소로는 투표할 수 없어요/).waitFor();
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }),
  );
  await page.getByRole('button', { name: '투표 주소 복사' }).click();
  const field = page.getByRole('textbox', { name: '투표 주소' });
  await field.waitFor();
  if ((await field.inputValue()) !== address) bad('직접 복사할 주소가 달라요');
  const picked = await field.evaluate((el) => el.selectionEnd - el.selectionStart);
  if (picked !== address.length) bad('직접 복사할 주소가 골라져 있지 않아요');
  await field.scrollIntoViewIfNeeded();
  await shot(page, name('03-address-manual'));

  // ── 확정에 다른 관리자의 승인이 필요한 초안 ──
  await page.getByRole('button', { name: '설정과 명부 확정 요청' }).click();
  await dialog.getByText('다른 관리자 1명이 승인하면 그때 확정돼요.', { exact: false }).waitFor();
  await dialog.getByRole('textbox').fill('후보 이름과 기간을 한 번 더 봐 주세요.');
  await shot(page, name('04-freeze-request'), { full: false });
  await dialog.getByRole('button', { name: '요청하기' }).click();
  await page.getByRole('heading', { name: '확정 승인을 기다리고 있어요' }).waitFor();
  if (await page.getByRole('button', { name: /명부 확정/ }).count())
    bad('확정 요청이 기다리는데 확정 단추가 또 보여요');
  if (draft.status !== 'DRAFT') bad('승인 전인데 선거가 확정됐어요');
  await shot(page, name('05-freeze-waiting'));
  const waiting = section('승인이 필요한 일');
  await waiting.getByRole('button', { name: '요청 거두기' }).click();
  await dialog.getByRole('button', { name: '요청 거두기' }).click();
  await page.getByRole('button', { name: '설정과 명부 확정 요청' }).waitFor();

  // 다른 관리자가 낸 확정 요청과, 선거가 끝나서 닫힌 이의신청이 함께 있는 승인 화면
  backends.propose(draft, 'FREEZE', 'u2', '후보 등록이 끝나서 확정하려고 해요.');
  await go(page, '/admin/approvals');
  const row = page.getByRole('listitem').filter({ hasText: '후보 등록이 끝나서' });
  await row.getByText(/그사이 초안이 바뀌면 이 요청은 끝나요/).waitFor();
  const closedRow = page.getByRole('listitem').filter({ hasText: '남궁솔' });
  await closedRow.getByText('처리하지 않음', { exact: true }).waitFor();
  if (await closedRow.getByText('반려', { exact: true }).count())
    bad('선거가 끝나서 닫힌 신청이 반려로 보여요');
  // 메뉴의 숫자는 기다리는 것만 센다. 닫힌 신청은 들어가지 않는다
  const pending = (x) => x.status === 'PENDING';
  const badge = requests.inbox.filter(pending).length + actions.filter(pending).length;
  await page
    .getByRole('link', { name: new RegExp(`수동 승인\\D*${badge}(?!\\d)`) })
    .first()
    .waitFor();
  await shot(page, name('06-approvals'));
  await row.getByRole('button', { name: '승인', exact: true }).click();
  await shot(page, name('07-freeze-approve'), { full: false });
  await row.getByRole('button', { name: '승인하기' }).click();
  await dialog.getByRole('button', { name: '승인하기' }).click();
  await row.getByText('실행됨').waitFor();
  if (draft.status !== 'FROZEN') bad('승인이 찼는데 선거가 확정되지 않았어요');

  // ── 개표 기준 미달 강제 개표 ──
  await go(page, '/admin/elections/gap-low');
  await page.getByRole('heading', { name: '개표 기준에 못 미쳤어요' }).waitFor();
  const progress = section('선거 진행');
  await progress.getByRole('button', { name: '강제 개표' }).click();
  const ask = progress.getByRole('button', { name: '승인 요청하기' });
  if (!(await ask.isDisabled())) bad('이유 없이 강제 개표를 요청할 수 있어요');
  await progress.getByLabel('강제로 개표하는 이유').fill(FORCE_REASON);
  await shot(page, name('08-force-form'));
  await ask.click();
  await dialog.getByText('다른 관리자 1명이 승인하면 실행돼요.').waitFor();
  await shot(page, name('09-force-confirm'), { full: false });
  await dialog.getByRole('button', { name: '요청하기' }).click();
  await progress.getByText('강제 개표 요청을 남겼어요.').waitFor();
  if (low.forcedTally) bad('승인 전인데 강제 개표가 실행됐어요');
  await shot(page, name('10-force-waiting'));
  await go(page, '/admin/elections/gap-low/tally');
  await page.getByText('개표 기준에 못 미쳐서 표를 열 수 없어요.').waitFor();
  backends.approveAs(
    actions.findLast((a) => a.electionId === 'gap-low'),
    'u2',
  );
  await go(page, '/admin/elections/gap-low');
  await page
    .getByText(/강제로 개표하기로 했어요/)
    .first()
    .waitFor();
  if (await progress.getByRole('button', { name: '강제 개표' }).count())
    bad('이미 강제로 개표하기로 했는데 강제 개표가 또 보여요');
  await shot(page, name('11-forced-monitor'));
  await go(page, '/admin/elections/gap-low/tally');
  await page
    .getByText(/못 미쳤지만 강제로 개표하기로 했어요/)
    .first()
    .waitFor();
  if (await page.getByText('개표 기준에 못 미쳐서 표를 열 수 없어요.').count())
    bad('강제로 개표하기로 했는데 표를 열 수 없다고 나와요');
  await page.getByText('운영위원회가 1월 14일 회의에서', { exact: false }).first().waitFor();
  await shot(page, name('12-forced-tally'));
  await go(page, '/elections/gap-low/trustee');
  await page
    .getByText(/강제로 개표하기로 했어요/)
    .first()
    .waitFor();
  await shot(page, name('13-forced-trustee'));
  await go(page, '/elections/gap-low');
  await page
    .getByText(/강제로 개표하기로 했어요/)
    .first()
    .waitFor();
  await shot(page, name('14-forced-detail'));

  backends.decryptAll(low);
  low.status = 'TALLIED';
  await go(page, '/admin/elections/gap-low/tally');
  await page
    .getByText(/강제로 개표한 결과예요/)
    .first()
    .waitFor();
  await shot(page, name('15-forced-tallied'));
  Object.assign(low, { status: 'PUBLISHED', publishedAt: at(0) });
  await go(page, '/elections/gap-low/result');
  await page
    .getByText(/강제로 개표한 결과예요/)
    .first()
    .waitFor();
  await page.getByText('운영위원회가 1월 14일 회의에서', { exact: false }).first().waitFor();
  await shot(page, name('16-forced-result'));

  // ── 투표가 끝난 뒤에만 보는 참여 현황 ──
  const reads = () =>
    backends.log.filter((c) => c.path === '/v1/elections/gap-late/participation').length;
  const readsBefore = reads();
  await go(page, '/admin/elections/gap-late');
  const part = section('참여 현황');
  await part.getByText(/투표가 끝난 뒤에만 볼 수 있게 정한 선거예요/).waitFor();
  if (await part.getByRole('button', { name: '참여 현황 보기' }).count())
    bad('아직 볼 수 없는데 참여 현황 보기가 눌려요');
  if (reads() !== readsBefore) bad('아직 볼 수 없는데 참여 현황을 요청했어요');
  await part.scrollIntoViewIfNeeded();
  await shot(page, name('17-participation-held'));
  Object.assign(late, { status: 'CLOSED', closesAt: at(-1) });
  await go(page, '/admin/elections/gap-late');
  await part.getByRole('button', { name: '참여 현황 보기' }).click();
  await part.getByRole('table').waitFor();

  // ── 선거가 끝나서 처리하지 않은 이의신청: 신청한 사람 ──
  await go(page, '/elections/gap-ended/not-eligible');
  await page.getByText(/반려된 것은 아니에요/).waitFor();
  if (await page.getByRole('textbox').count()) bad('끝난 선거인데 다시 신청할 수 있어요');
  await shot(page, name('18-request-closed'));

  await context.close();
  // 만든 것을 모두 지운다
  for (const id of made) elections.delete(id);
  actions.splice(0, actions.length, ...actions.filter((a) => !made.includes(a.electionId)));
  requests.inbox.splice(requests.inbox.indexOf(closedRequest), 1);
  requests.mine.delete(ended.id);
  const forced = access.audit.find((x) => x.action === 'election.tally.force');
  if (!forced) bad('강제 개표의 감사 기록이 없어요');
}

module.exports = { lifecycleScenario };
