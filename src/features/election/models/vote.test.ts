import {
  assembleTally,
  boardHead,
  chainNext,
  checkBallot,
  checkToken,
  electionKey,
  genesis,
  receiptOf,
  token as blindToken,
  trusteeKeygen,
} from 'gpyo-crypto';
import { beforeAll, describe, expect, it } from 'vitest';

import { type FetchLike, createApiClient } from '@/common/lib';
import { bytesToHex, hexToBytes } from '@/common/utils';

import { checkBoard, decryptShare } from './board';
import { createBoxClient, resolveBoxUrl } from './box-client';
import { electionApi } from './election-api';
import { type BoardJson, type ElectionJson } from './types';
import {
  TokenUnavailableError,
  auditPreparedBallot,
  issueVotingToken,
  prepareBallot,
  submitBallot,
} from './vote';
import { createVoteStore, memoryStorage } from './vote-store';

const API = 'https://api.gpyo.test/v1';
const BOX = 'https://box.gpyo.test/v1';
const SESSION = 'session.jwt.value';
/** 이 기기에 로그인한 사용자 */
const me = () => 'user-1';

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  init: RequestInit;
};

let issuer: blindToken.IssuerSecret;
let otherIssuer: blindToken.IssuerSecret;
let election: ElectionJson;
let trusteeSecrets: string[];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** gpyo-api 와 gpyo-box 를 흉내 내는 fetch. 진짜 발급 키로 서명하고, 진짜 검증 함수로 표를 받는다. */
function fakeBackends(opts: { signWith?: blindToken.IssuerSecret; tamperReceipt?: boolean } = {}) {
  const calls: Call[] = [];
  const board: BoardJson = { format: 'gpyo-board/v1', election, entries: [], tally: null };
  const issuedTo = new Set<string>();
  const fetch: FetchLike = async (url, init = {}) => {
    const headers = Object.fromEntries(
      Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [
        k.toLowerCase(),
        v,
      ]),
    );
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ url, method: init.method ?? 'GET', headers, body, init });

    if (url === `${API}/elections/${election.id}/token`) {
      const who = headers.authorization ?? '';
      if (who !== `Bearer ${SESSION}`)
        return json(401, { code: 'UNAUTHENTICATED', message: '로그인이 필요해요.' });
      if (issuedTo.has(who))
        return json(409, { code: 'TOKEN_ALREADY_ISSUED', message: '이미 발급받았어요.' });
      issuedTo.add(who);
      const sig = blindToken.blindSign(opts.signWith ?? issuer, hexToBytes(body.blinded));
      return json(200, { blindSig: bytesToHex(sig) });
    }
    if (url === `${BOX}/elections/${election.id}/ballots`) {
      if (!checkToken(election, body.token, body.signature))
        return json(403, { code: 'BAD_TOKEN', message: '투표권이 유효하지 않아요.' });
      if (board.entries.some((e) => e.token === body.token))
        return json(409, { code: 'TOKEN_USED', message: '이미 쓴 투표권이에요.' });
      checkBallot(election, electionKey(election).h, body.token, body.ballot);
      const receipt = receiptOf(body.ballot);
      const prev = board.entries.at(-1)?.chainHash ?? genesis(election.id);
      const chainHash = chainNext(prev, body.token, 0, receipt);
      board.entries.push({ ...body, revision: 0, receipt, chainHash });
      return json(200, {
        receipt: opts.tamperReceipt
          ? receipt.replace(/^./, (c) => (c === '0' ? '1' : '0'))
          : receipt,
        revision: 0,
        chainHash,
      });
    }
    return json(404, { code: 'NOT_FOUND', message: '없는 주소예요.' });
  };
  const api = electionApi(createApiClient({ baseUrl: API, getToken: () => SESSION, fetch }));
  const box = createBoxClient(fetch);
  return { calls, board, api, box };
}

beforeAll(async () => {
  [issuer, otherIssuer] = await Promise.all([
    blindToken.generateIssuerKey(2048),
    blindToken.generateIssuerKey(2048),
  ]);
  const id = 'e-test-1';
  const trustees = [0, 1].map((i) => trusteeKeygen(id, i));
  trusteeSecrets = trustees.map((t) => t.x);
  election = {
    id,
    title: '제16대 G하우스장 선거',
    contests: [{ title: '하우스장', options: ['김하늘', '박바다', '기권'] }],
    issuerKey: { n: issuer.n.toString(16), e: issuer.e.toString(16) },
    trustees: trustees.map((t) => t.pub),
    allowRevote: false,
  };
});

describe('투표권 발급', () => {
  it('가려진 값만 보내고, 돌려받은 서명을 벗기면 투표함이 받아 주는 투표권이 된다', async () => {
    const { calls, api } = fakeBackends();
    const store = createVoteStore(memoryStorage(), me);

    const issued = await issueVotingToken({ election, api, store });

    expect(issued.token).toMatch(/^[0-9a-f]{64}$/);
    expect(checkToken(election, issued.token, issued.signature)).toBe(true);
    expect(store.getToken(election.id)).toEqual(issued);

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.headers.authorization).toBe(`Bearer ${SESSION}`);
    expect(Object.keys(call.body as object)).toEqual(['blinded']);
    // 발급 서비스로 간 요청 어디에도 토큰과 서명이 없다
    const sent = JSON.stringify(call.body) + call.url;
    expect(sent).not.toContain(issued.token);
    expect(sent).not.toContain(issued.signature);
  });

  it('저장된 것은 토큰과 서명뿐이다', async () => {
    const { api } = fakeBackends();
    const storage = memoryStorage();
    const seen: [string, string][] = [];
    const store = createVoteStore(
      {
        ...storage,
        setItem: (k, v) => {
          seen.push([k, v]);
          storage.setItem(k, v);
        },
      },
      me,
    );
    await issueVotingToken({ election, api, store });
    // 투표권 하나와, 로그아웃할 때 지울 것을 찾는 선거 id 목록 하나
    expect(seen.map(([k]) => k)).toEqual([
      `gpyo.v2.token.user-1.${election.id}`,
      'gpyo.v2.index.user-1',
    ]);
    expect(Object.keys(JSON.parse(seen[0][1])).sort()).toEqual(['signature', 'token']);
    expect(JSON.parse(seen[1][1])).toEqual([election.id]);
  });

  it('이미 받은 투표권이 있으면 다시 요청하지 않는다', async () => {
    const { calls, api } = fakeBackends();
    const store = createVoteStore(memoryStorage(), me);
    const first = await issueVotingToken({ election, api, store });
    const second = await issueVotingToken({ election, api, store });
    expect(second).toEqual(first);
    expect(calls).toHaveLength(1);
  });

  it('서버가 이미 발급했다고 하는데 이 기기에 투표권이 없으면 알려 준다', async () => {
    const { api } = fakeBackends();
    await issueVotingToken({ election, api, store: createVoteStore(memoryStorage(), me) });
    const empty = createVoteStore(memoryStorage(), me);
    await expect(issueVotingToken({ election, api, store: empty })).rejects.toBeInstanceOf(
      TokenUnavailableError,
    );
    expect(empty.getToken(election.id)).toBeNull();
  });

  it('같은 기기의 다른 사용자는 앞 사람의 투표권을 쓰지 않고 자기 것을 받는다', async () => {
    const { calls, api } = fakeBackends();
    const device = memoryStorage();
    let user: string | null = 'user-a';
    const store = createVoteStore(device, () => user);
    const first = await issueVotingToken({ election, api, store });
    // 앞 사람이 로그아웃하지 않고 자리를 떴다. 다음 사람이 같은 브라우저에서 로그인한다.
    user = 'user-b';
    expect(store.getToken(election.id)).toBeNull();
    // 가짜 서버는 세션 하나만 알기 때문에 두 번째 발급을 거절한다. 중요한 것은 요청이 나갔다는 것,
    // 그리고 앞 사람의 투표권이 돌아오지 않았다는 것이다.
    await expect(issueVotingToken({ election, api, store })).rejects.toBeInstanceOf(
      TokenUnavailableError,
    );
    expect(calls).toHaveLength(2);
    expect(store.getToken(election.id)).toBeNull();
    user = 'user-a';
    expect(store.getToken(election.id)).toEqual(first);
  });

  it('로그인한 사용자를 모르면 투표권을 요청하지 않는다', async () => {
    const { calls, api } = fakeBackends();
    const store = createVoteStore(memoryStorage(), () => null);
    await expect(issueVotingToken({ election, api, store })).rejects.toThrow('로그인');
    expect(calls).toHaveLength(0);
  });

  it('사용자를 구분하지 않던 옛 저장분은 서버가 이미 발급했다고 답했을 때만, 서명이 맞을 때만 옮겨 쓴다', async () => {
    const { api } = fakeBackends();
    const device = memoryStorage();
    const store = createVoteStore(device, me);
    // 판올림 전에 받아 둔 투표권: 서버는 이 사용자에게 이미 발급했다
    const old = await issueVotingToken({
      election,
      api,
      store: createVoteStore(memoryStorage(), me),
    });
    device.setItem(`gpyo.token.${election.id}`, JSON.stringify(old));
    expect(store.getToken(election.id)).toBeNull();
    expect(await issueVotingToken({ election, api, store })).toEqual(old);
    expect(device.getItem(`gpyo.token.${election.id}`)).toBeNull();
    expect(store.getToken(election.id)).toEqual(old);

    // 서명이 이 선거의 발급 키로 된 것이 아니면 옮기지 않는다
    const other = createVoteStore(memoryStorage(), me);
    const forged = memoryStorage();
    forged.setItem(
      `gpyo.token.${election.id}`,
      JSON.stringify({ token: old.token, signature: 'ab'.repeat(256) }),
    );
    await expect(
      issueVotingToken({ election, api, store: createVoteStore(forged, me) }),
    ).rejects.toBeInstanceOf(TokenUnavailableError);
    expect(other.getToken(election.id)).toBeNull();
  });

  it('다른 키로 한 서명은 받아들이지 않고 저장하지도 않는다', async () => {
    const { api } = fakeBackends({ signWith: otherIssuer });
    const store = createVoteStore(memoryStorage(), me);
    await expect(issueVotingToken({ election, api, store })).rejects.toThrow();
    expect(store.getToken(election.id)).toBeNull();
  });
});

describe('표 만들기와 열어 보기', () => {
  it('앱이 만든 표는 투표함의 검사(checkBallot)를 통과한다', async () => {
    const { api } = fakeBackends();
    const token = await issueVotingToken({
      election,
      api,
      store: createVoteStore(memoryStorage(), me),
    });
    const prepared = prepareBallot(election, token, [1]);
    expect(() =>
      checkBallot(election, electionKey(election).h, token.token, prepared.ballot),
    ).not.toThrow();
    expect(prepared.receipt).toBe(receiptOf(prepared.ballot));
    expect(prepared.receipt).toMatch(/^[0-9a-f]{64}$/);
  });

  it('열어 본 표는 고른 선택과 맞고, 다른 선택과는 맞지 않는다', async () => {
    const { api } = fakeBackends();
    const token = await issueVotingToken({
      election,
      api,
      store: createVoteStore(memoryStorage(), me),
    });
    const prepared = prepareBallot(election, token, [0]);

    const audit = auditPreparedBallot(election, prepared);
    expect(audit.ok).toBe(true);
    expect(audit.record.format).toBe('gpyo-audit/v1');
    expect(audit.record.opening).toEqual(prepared.opening);
    // 열기 전에 화면에 보여 준 검증 코드가 기록에 들어 있고, 표에서 다시 계산한 값과 같다
    expect(audit.record.receipt).toBe(prepared.receipt);
    expect(audit.record.receipt).toBe(receiptOf(audit.record.ballot));
    // 감사 기록에는 투표권이 들어가지 않는다
    expect(JSON.stringify(audit.record)).not.toContain(token.signature);

    expect(auditPreparedBallot(election, { ...prepared, choices: [1] }).ok).toBe(false);
  });

  it('열어 본 뒤 새로 만든 표는 앞의 표와 다르다', async () => {
    const { api } = fakeBackends();
    const token = await issueVotingToken({
      election,
      api,
      store: createVoteStore(memoryStorage(), me),
    });
    const first = prepareBallot(election, token, [2]);
    const fresh = prepareBallot(election, token, [2]);
    expect(fresh.ballot).not.toBe(first.ballot);
    expect(fresh.receipt).not.toBe(first.receipt);
    expect(fresh.opening).not.toEqual(first.opening);
  });
});

describe('투표함 제출', () => {
  it('Authorization 헤더와 쿠키 없이, 토큰·서명·표만 보낸다', async () => {
    const { calls, api, box, board } = fakeBackends();
    const store = createVoteStore(memoryStorage(), me);
    const token = await issueVotingToken({ election, api, store });
    const prepared = prepareBallot(election, token, [1]);

    const stored = await submitBallot({
      electionId: election.id,
      boxUrl: BOX,
      box,
      token,
      prepared,
      store,
    });

    const boxCalls = calls.filter((c) => c.url.startsWith(BOX));
    expect(boxCalls).toHaveLength(1);
    const [call] = boxCalls;
    expect(call.method).toBe('POST');
    expect(Object.keys(call.headers)).not.toContain('authorization');
    expect(Object.keys(call.headers)).not.toContain('cookie');
    expect(JSON.stringify(call.headers)).not.toContain(SESSION);
    expect(call.init.credentials).toBe('omit');
    expect(call.init.referrerPolicy).toBe('no-referrer');
    expect(Object.keys(call.body as object).sort()).toEqual(['ballot', 'signature', 'token']);
    // 난수(opening)는 투표함으로 가지 않는다
    for (const r of prepared.opening.flat()) expect(JSON.stringify(call.body)).not.toContain(r);

    expect(stored.receipt).toBe(prepared.receipt);
    expect(store.getReceipt(election.id)).toEqual(stored);
    expect(board.entries).toHaveLength(1);
    // 다시 투표할 수 없는 선거: 낸 뒤에는 투표권을 이 기기에 남기지 않는다
    expect(store.getToken(election.id)).toBeNull();
  });

  it('화면에 보여 준 검증 코드와 다른 표는 내지 않는다', async () => {
    const { calls, api, box } = fakeBackends();
    const store = createVoteStore(memoryStorage(), me);
    const token = await issueVotingToken({ election, api, store });
    const shown = prepareBallot(election, token, [0]);
    const other = prepareBallot(election, token, [1]);
    await expect(
      submitBallot({
        electionId: election.id,
        boxUrl: BOX,
        box,
        token,
        prepared: other,
        store,
        shownReceipt: shown.receipt,
      }),
    ).rejects.toThrow('보여 드린 표');
    expect(calls.filter((c) => c.url.startsWith(BOX))).toHaveLength(0);
    const stored = await submitBallot({
      electionId: election.id,
      boxUrl: BOX,
      box,
      token,
      prepared: shown,
      store,
      shownReceipt: shown.receipt,
    });
    expect(stored.receipt).toBe(shown.receipt);
  });

  it('투표함이 다른 검증 코드를 돌려주면 받아들이지 않는다', async () => {
    const { api, box } = fakeBackends({ tamperReceipt: true });
    const store = createVoteStore(memoryStorage(), me);
    const token = await issueVotingToken({ election, api, store });
    const prepared = prepareBallot(election, token, [0]);
    await expect(
      submitBallot({ electionId: election.id, boxUrl: BOX, box, token, prepared, store }),
    ).rejects.toMatchObject({ code: 'RECEIPT_MISMATCH' });
    expect(store.getReceipt(election.id)).toBeNull();
  });

  it('설정된 투표함 출처와 다른 주소로는 보내지 않는다', () => {
    expect(resolveBoxUrl(`${BOX}/`, BOX)).toBe(BOX);
    expect(() => resolveBoxUrl('https://evil.example/v1', BOX)).toThrow();
  });
});

describe('게시판 검증과 개표', () => {
  it('여러 명이 투표한 게시판을 위원들이 복호화하면 브라우저 검증이 득표를 다시 계산해 낸다', async () => {
    const backends = fakeBackends();
    const picks = [0, 1, 0, 2, 0];
    for (const [i, pick] of picks.entries()) {
      // 유권자마다 다른 세션, 다른 기기
      const voter = fakeVoter(`voter-${i}`);
      const token = await issueVotingToken({ election, api: voter.api, store: voter.store });
      await submitBallot({
        electionId: election.id,
        boxUrl: BOX,
        box: backends.box,
        token,
        prepared: prepareBallot(election, token, [pick]),
        store: voter.store,
      });
    }
    const board = backends.board;
    // 개표 전: 기록만 확인하고 득표는 없다
    expect(checkBoard(board, { electionId: election.id })).toMatchObject({
      ok: true,
      counts: null,
      entries: 5,
    });

    const shares = trusteeSecrets.map((x, i) =>
      decryptShare(board, i, x, boardHead(board), election),
    );
    board.tally = assembleTally(board, shares);

    const result = {
      counts: [[3, 1, 1]],
      electorate: 12,
      issued: 5,
      ballots: 5,
      boardHeadHash: board.entries.at(-1)!.chainHash,
    };
    expect(checkBoard(board, { electionId: election.id, result })).toMatchObject({
      ok: true,
      counts: [[3, 1, 1]],
      entries: 5,
      counted: 5,
    });

    // 공표된 득표가 다르면 실패한다
    expect(
      checkBoard(board, { electionId: election.id, result: { ...result, counts: [[2, 2, 1]] } }),
    ).toMatchObject({ ok: false });
    // 표 하나를 지우면 실패한다
    const removed = { ...board, entries: board.entries.slice(1) };
    expect(checkBoard(removed, { electionId: election.id })).toMatchObject({ ok: false });
    // 다른 선거의 게시판이면 실패한다
    expect(checkBoard(board, { electionId: 'other' })).toMatchObject({ ok: false });
  });
});

/** 자기 세션과 자기 기기를 가진 유권자. 발급은 한 번만 된다. */
function fakeVoter(name: string) {
  const issuedOnce = { done: false };
  return {
    store: createVoteStore(memoryStorage(), me),
    api: {
      issueToken: async (_id: string, blinded: string) => {
        if (issuedOnce.done) throw new Error(`${name}: 두 번 발급`);
        issuedOnce.done = true;
        return { blindSig: bytesToHex(blindToken.blindSign(issuer, hexToBytes(blinded))) };
      },
    },
  };
}
