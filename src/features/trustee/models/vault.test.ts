import { createHmac, randomBytes as nodeRandom } from 'node:crypto';

import { trusteeKeygen } from 'gpyo-crypto';
import { describe, expect, it } from 'vitest';

import { HttpError } from '@/common/lib/http';

import { toB64u } from './bytes';
import { thresholdKeyId } from './escrow';
import { type PasskeyProvider } from './passkey';
import { encodePhrase, newPhraseEntropy } from './phrase';
import {
  type VaultDeps,
  createAccountPasskey,
  initVault,
  openKey,
  replacePasskey,
  replacePhrase,
  storeKey,
  unlock,
} from './vault';
import { type EscrowBlob, type VaultApi, type VaultInfo, type VaultPut } from './vault-api';

/**
 * 가짜 인증기 한 대. 진짜처럼: 자격 증명마다 비밀이 있고, PRF 값은 그 비밀과 입력으로 정해지며,
 * 같은 사이트·같은 사용자로 다시 만들면 옛 자격 증명을 덮어쓴다.
 */
function fakeDevice(opts: { prf?: boolean; prfAtCreate?: boolean; known?: boolean | null } = {}) {
  const creds = new Map<string, { secret: Buffer; rpId: string; user: string }>();
  const log = { create: 0, get: 0, forgot: [] as string[] };
  const prfOf = (id: string, salt: Uint8Array) =>
    new Uint8Array(createHmac('sha256', creds.get(id)!.secret).update(salt).digest());
  const provider: PasskeyProvider = {
    prfSupport: async () => (opts.known === undefined ? null : opts.known),
    async create({ rpId, user, prfSalt }) {
      log.create++;
      const who = Buffer.from(user.id).toString('hex');
      for (const [id, c] of creds) if (c.rpId === rpId && c.user === who) creds.delete(id);
      const credentialId = new Uint8Array(nodeRandom(32));
      const id = toB64u(credentialId);
      creds.set(id, { secret: nodeRandom(32), rpId, user: who });
      const enabled = opts.prf !== false;
      return {
        credentialId,
        prfEnabled: enabled,
        prf: enabled && opts.prfAtCreate ? prfOf(id, prfSalt) : null,
      };
    },
    async get({ rpId, credentialId, prfSalt }) {
      log.get++;
      const id = toB64u(credentialId);
      const c = creds.get(id);
      if (!c || c.rpId !== rpId)
        throw Object.assign(new Error('no credential'), { name: 'NotAllowedError' });
      return { prf: opts.prf === false ? null : prfOf(id, prfSalt) };
    },
    async forget({ credentialId }) {
      log.forgot.push(toB64u(credentialId));
      creds.delete(toB64u(credentialId));
    },
  };
  return { provider, log, creds };
}

/** 가짜 gpyo-api: 진짜와 같은 규칙으로 받는다(세대 확인, 전부 다시 감쌌는지). 사용자마다 따로 본다. */
function fakeServer() {
  type Row = EscrowBlob & { userId: string; title: string };
  const vaults = new Map<string, VaultInfo>();
  const rows: Row[] = [];
  const puts: VaultPut[] = [];
  const now = () => new Date().toISOString();
  const view = (userId: string): VaultInfo => {
    const v = vaults.get(userId);
    return {
      format: 'gpyo-key-vault/v1',
      passkey: v?.passkey ?? null,
      phrase: v?.phrase ?? null,
      escrows: rows
        .filter((r) => r.userId === userId)
        .map((r) => ({
          electionId: r.electionId,
          title: r.title,
          status: 'DRAFT',
          index: r.index,
          h: r.h,
          registered: true,
          passkey: !!r.passkey,
          passkeyVerifiedAt: r.passkeyVerifiedAt,
          phraseVerifiedAt: r.phraseVerifiedAt,
          updatedAt: r.updatedAt,
        })),
    };
  };
  const checkExpect = (userId: string, e: { passkeyGen: number; phraseGen: number }) => {
    const v = view(userId);
    if ((v.passkey?.gen ?? 0) !== e.passkeyGen || (v.phrase?.gen ?? 0) !== e.phraseGen)
      throw new HttpError(409, 'VAULT_CHANGED', '보관소가 다른 곳에서 바뀌었습니다.');
  };
  const api = (userId: string, indexOf: (electionId: string) => number): VaultApi => ({
    get: async () => view(userId),
    async put(body) {
      puts.push(structuredClone(body));
      checkExpect(userId, body.expect);
      const mine = rows.filter((r) => r.userId === userId);
      const ok =
        body.escrows.length === mine.length &&
        mine.every((r) => {
          const g = body.escrows.find((e) => e.electionId === r.electionId && e.h === r.h);
          return !!g && !!g.passkey === !!body.passkey && !!g.phrase === !!body.phrase;
        });
      if (!ok) throw new HttpError(422, 'REWRAP_INCOMPLETE', '전부 다시 감싸서 내야 합니다.');
      for (const r of mine) {
        const g = body.escrows.find((e) => e.electionId === r.electionId && e.h === r.h)!;
        if (g.passkey) r.passkey = g.passkey;
        if (g.phrase) r.phrase = g.phrase;
      }
      const v = view(userId);
      vaults.set(userId, {
        ...v,
        passkey: body.passkey
          ? { ...body.passkey, gen: (v.passkey?.gen ?? 0) + 1, setAt: now() }
          : v.passkey,
        phrase: {
          publicKey: body.phrase?.publicKey ?? v.phrase!.publicKey,
          gen: (v.phrase?.gen ?? 0) + (body.phrase ? 1 : 0),
          setAt: now(),
          tag: body.phraseTag ?? null,
        },
      });
      return view(userId);
    },
    reset: () => Promise.reject(new Error('unused')),
    allEscrows: async () => structuredClone(rows.filter((r) => r.userId === userId)),
    async getEscrow(electionId, h) {
      const r = rows.find(
        (x) => x.userId === userId && x.electionId === electionId && (!h || x.h === h),
      );
      if (!r) throw new HttpError(404, 'ESCROW_NOT_FOUND', '맡겨 둔 키가 없습니다.');
      return structuredClone(r);
    },
    async putEscrow(electionId, body) {
      checkExpect(userId, body.expect);
      const i = rows.findIndex((x) => x.userId === userId && x.electionId === electionId);
      const row: Row = {
        format: 'gpyo-trustee-escrow/v1',
        userId,
        title: `선거 ${electionId}`,
        electionId,
        index: indexOf(electionId),
        h: body.h,
        passkey: body.passkey ?? null,
        phrase: body.phrase,
        passkeyVerifiedAt: null,
        phraseVerifiedAt: null,
        updatedAt: now(),
      };
      if (i >= 0) rows[i] = row;
      else rows.push(row);
      return structuredClone(row);
    },
    async markVerified(electionId, body) {
      const r = rows.find(
        (x) => x.userId === userId && x.electionId === electionId && x.h === body.h,
      )!;
      if (body.factor === 'passkey') r.passkeyVerifiedAt = now();
      else r.phraseVerifiedAt = now();
      return structuredClone(r);
    },
  });
  return { api, rows, vaults, puts };
}

const RP = 'gpyo.example';
const key = (electionId: string, index: number) => {
  const k = trusteeKeygen(electionId, index);
  return { electionId, index, x: k.x, h: k.pub.h };
};
function account(server: ReturnType<typeof fakeServer>, id: string, device = fakeDevice()) {
  const deps: VaultDeps = {
    api: server.api(id, (e) => (e === 'e-2' ? 1 : 0)),
    passkeys: device.provider,
    rpId: RP,
    user: { id, name: '김지스트', studentId: '20245001' },
  };
  return { deps, device };
}
async function setup(a: ReturnType<typeof account>) {
  const entropy = newPhraseEntropy();
  const words = (await encodePhrase(entropy)).join(' ');
  const passkey = await createAccountPasskey(a.deps, await a.deps.api.get());
  const { vault, unlocked } = await initVault(a.deps, await a.deps.api.get(), { passkey, entropy });
  return { entropy, words, vault, unlocked, passkey };
}

describe('키 보관소의 흐름 (가짜 인증기, 가짜 서버)', () => {
  it('패스키 하나로 두 선거의 키를 맡기고, 패스키로도 복구 문구로도 연다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    expect(s.vault.passkey?.gen).toBe(1);
    expect(s.vault.phrase?.tag).toBeTruthy();
    expect(a.device.log.create).toBe(1);

    const k1 = key('e-1', 0);
    const k2 = key('e-2', 1);
    await storeKey(a.deps, s.vault, s.unlocked, k1);
    // 두 번째 선거: 다른 날, 새로 연 화면. 패스키를 새로 만들지 않고 확인만 한다
    const later = await a.deps.api.get();
    await expect(createAccountPasskey(a.deps, later)).rejects.toThrow('이미 패스키가 있어요');
    const u = await unlock(a.deps, later, { kind: 'passkey' });
    await storeKey(a.deps, later, u, k2);
    expect(a.device.log.create).toBe(1);
    expect(a.device.creds.size).toBe(1);

    // 서버에는 암호문만 있다
    const stored = JSON.stringify([server.rows, [...server.vaults], server.puts]);
    for (const secret of [k1.x, k2.x, toB64u(s.entropy), ...s.words.split(' ').slice(0, 3)])
      expect(stored).not.toContain(secret);
    // 맡길 때 되받아 풀어 봤으므로 확인 시각이 남는다
    expect(server.rows.map((r) => !!r.passkeyVerifiedAt)).toEqual([true, true]);

    const v = await a.deps.api.get();
    const byPasskey = await unlock(a.deps, v, { kind: 'passkey' });
    expect(await openKey(a.deps, byPasskey, k1)).toBe(k1.x);
    expect(await openKey(a.deps, byPasskey, k2)).toBe(k2.x);
    const byPhrase = await unlock(a.deps, v, { kind: 'phrase', words: s.words });
    expect(await openKey(a.deps, byPhrase, k1)).toBe(k1.x);
    expect(await openKey(a.deps, byPhrase, k2)).toBe(k2.x);
    expect(server.rows.map((r) => !!r.phraseVerifiedAt)).toEqual([true, true]);

    // 틀린 문구, 남의 문구
    const other = (await encodePhrase(newPhraseEntropy())).join(' ');
    await expect(unlock(a.deps, v, { kind: 'phrase', words: other })).rejects.toMatchObject({
      reason: 'WRONG_PHRASE',
    });
    await expect(unlock(a.deps, v, { kind: 'phrase', words: '가격 가끔' })).rejects.toMatchObject({
      reason: 'LENGTH',
    });
    // 패스키가 있는 계정은 문구만으로는 새 키를 맡길 수 없다(패스키로도 감싸야 하므로)
    await expect(storeKey(a.deps, v, byPhrase, key('e-3', 0))).rejects.toMatchObject({
      reason: 'NEED_PASSKEY',
    });
  });

  it('만들 때 PRF 값을 주는 인증기면 확인을 한 번 덜 한다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a', fakeDevice({ prfAtCreate: true }));
    const s = await setup(a);
    expect(a.device.log).toMatchObject({ create: 1, get: 0 });
    const k = key('e-1', 0);
    await storeKey(a.deps, s.vault, s.unlocked, k);
    expect(await openKey(a.deps, await unlock(a.deps, s.vault, { kind: 'passkey' }), k)).toBe(k.x);
  });

  it('패스키를 바꾸면 두 선거의 키를 모두 새 패스키로 다시 감싸고, 옛 패스키로는 열리지 않는다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const k1 = key('e-1', 0);
    const k2 = key('e-2', 1);
    await storeKey(a.deps, s.vault, s.unlocked, k1);
    await storeKey(a.deps, s.vault, s.unlocked, k2);
    const before = structuredClone(server.rows);
    const oldUnlocked = s.unlocked;

    // 기기를 잃어버렸다: 새 기기에서 복구 문구로 연다
    const b = account(server, 'u-a');
    const v = await b.deps.api.get();
    await expect(unlock(b.deps, v, { kind: 'passkey' })).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
    const u = await unlock(b.deps, v, { kind: 'phrase', words: s.words });
    const done = await replacePasskey(b.deps, v, u);
    expect(done?.vault.passkey?.gen).toBe(2);
    expect(done?.vault.passkey?.credentialId).not.toBe(v.passkey?.credentialId);
    expect(done?.vault.phrase?.gen).toBe(1);
    // 한 번의 요청에 두 보관분이 다 들어 있다
    const put = server.puts.at(-1)!;
    expect(put.escrows.map((e) => [e.electionId, !!e.passkey, !!e.phrase])).toEqual([
      ['e-1', true, false],
      ['e-2', true, false],
    ]);
    expect(server.rows.map((r) => r.passkey?.ct)).not.toEqual(before.map((r) => r.passkey?.ct));
    expect(server.rows.map((r) => r.phrase.ct)).toEqual(before.map((r) => r.phrase.ct));

    const fresh = await unlock(b.deps, done!.vault, { kind: 'passkey' });
    expect(await openKey(b.deps, fresh, k1)).toBe(k1.x);
    expect(await openKey(b.deps, fresh, k2)).toBe(k2.x);
    // 복구 문구는 그대로 쓴다
    const byPhrase = await unlock(b.deps, done!.vault, { kind: 'phrase', words: s.words });
    expect(await openKey(b.deps, byPhrase, k2)).toBe(k2.x);
    // 옛 패스키의 값으로는 새 보관분이 열리지 않는다
    await expect(openKey(a.deps, oldUnlocked, k1)).rejects.toMatchObject({ reason: 'WRONG_KEY' });
    // 옛 화면이 들고 있던 정보로 맡기려 하면 서버가 받지 않는다
    await expect(storeKey(a.deps, v, oldUnlocked, key('e-3', 0))).rejects.toMatchObject({
      code: 'VAULT_CHANGED',
    });
  });

  it('지금 패스키로 확인하고 패스키를 바꿀 수도 있다. 같은 기기에서는 옛 패스키가 남지 않는다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const k1 = key('e-1', 0);
    await storeKey(a.deps, s.vault, s.unlocked, k1);
    const v = await a.deps.api.get();
    const done = await replacePasskey(a.deps, v, await unlock(a.deps, v, { kind: 'passkey' }));
    expect(a.device.creds.size).toBe(1);
    expect(await openKey(a.deps, await unlock(a.deps, done!.vault, { kind: 'passkey' }), k1)).toBe(
      k1.x,
    );
    expect(
      await openKey(
        a.deps,
        await unlock(a.deps, done!.vault, { kind: 'phrase', words: s.words }),
        k1,
      ),
    ).toBe(k1.x);
  });

  it('복구 문구를 바꾸면 두 선거의 키를 모두 새 문구로 다시 감싸고, 옛 문구로는 열리지 않는다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const k1 = key('e-1', 0);
    const k2 = key('e-2', 1);
    await storeKey(a.deps, s.vault, s.unlocked, k1);
    await storeKey(a.deps, s.vault, s.unlocked, k2);
    const v = await a.deps.api.get();
    const before = structuredClone(server.rows);
    const oldPhrase = await unlock(a.deps, v, { kind: 'phrase', words: s.words });
    // 패스키가 있는 계정은 패스키로 확인해야 문구를 바꾼다
    await expect(replacePhrase(a.deps, v, oldPhrase, newPhraseEntropy())).rejects.toMatchObject({
      reason: 'NEED_PASSKEY',
    });
    const entropy = newPhraseEntropy();
    const words = (await encodePhrase(entropy)).join(' ');
    const done = await replacePhrase(
      a.deps,
      v,
      await unlock(a.deps, v, { kind: 'passkey' }),
      entropy,
    );
    expect([done.vault.passkey?.gen, done.vault.phrase?.gen]).toEqual([1, 2]);
    expect(server.puts.at(-1)!.escrows.map((e) => [e.electionId, !!e.passkey, !!e.phrase])).toEqual(
      [
        ['e-1', false, true],
        ['e-2', false, true],
      ],
    );
    expect(server.rows.map((r) => r.passkey?.ct)).toEqual(before.map((r) => r.passkey?.ct));

    const byNew = await unlock(a.deps, done.vault, { kind: 'phrase', words });
    expect(await openKey(a.deps, byNew, k1)).toBe(k1.x);
    expect(await openKey(a.deps, byNew, k2)).toBe(k2.x);
    await expect(
      unlock(a.deps, done.vault, { kind: 'phrase', words: s.words }),
    ).rejects.toMatchObject({
      reason: 'WRONG_PHRASE',
    });
    await expect(openKey(a.deps, oldPhrase, k1)).rejects.toMatchObject({ reason: 'WRONG_KEY' });
    // 패스키로는 그대로 열리고, 새 문구의 공개키도 패스키로 인증돼 있다
    const byPasskey = await unlock(a.deps, done.vault, { kind: 'passkey' });
    expect(await openKey(a.deps, byPasskey, k1)).toBe(k1.x);
  });

  it('하나라도 풀리지 않으면 수단을 바꾸지 않는다(새 패스키도 만들지 않는다)', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    await storeKey(a.deps, s.vault, s.unlocked, key('e-1', 0));
    await storeKey(a.deps, s.vault, s.unlocked, key('e-2', 1));
    server.rows[1].phrase = { ...server.rows[1].phrase, ct: server.rows[0].phrase.ct };
    const v = await a.deps.api.get();
    const puts = server.puts.length;
    const creates = a.device.log.create;
    const u = await unlock(a.deps, v, { kind: 'phrase', words: s.words });
    await expect(replacePasskey(a.deps, v, u)).rejects.toThrow(
      '"선거 e-2"의 키를 열지 못해서 아무것도 바꾸지 않았어요',
    );
    expect(server.puts.length).toBe(puts);
    expect(a.device.log.create).toBe(creates);
    expect((await a.deps.api.get()).passkey?.gen).toBe(1);
  });

  it('계정 A 의 보관분은 계정 B 의 패스키나 복구 문구로 열리지 않는다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const b = account(server, 'u-b');
    const sa = await setup(a);
    const sb = await setup(b);
    const ka = key('e-1', 0);
    await storeKey(a.deps, sa.vault, sa.unlocked, ka);
    // 서버가(또는 DB 를 고친 누군가가) A 의 보관분을 B 에게 돌려준다
    const leak = (await a.deps.api.getEscrow('e-1')) as EscrowBlob;
    const evil: VaultDeps = {
      ...b.deps,
      api: { ...b.deps.api, getEscrow: async () => leak, markVerified: async () => leak },
    };
    for (const m of [{ kind: 'passkey' as const }, { kind: 'phrase' as const, words: sb.words }]) {
      const u = await unlock(b.deps, sb.vault, m);
      await expect(openKey(evil, u, ka)).rejects.toMatchObject({ reason: 'WRONG_KEY' });
    }
    // B 가 A 의 계정 id 를 사칭해도(문맥을 맞춰도) 비밀이 달라 열리지 않는다
    const posing: VaultDeps = { ...evil, user: { ...evil.user, id: 'u-a' } };
    const u = await unlock(b.deps, sb.vault, { kind: 'phrase', words: sb.words });
    await expect(openKey(posing, u, ka)).rejects.toMatchObject({ reason: 'WRONG_KEY' });
    // A 의 패스키는 A 의 기기에만 있다
    const stolen: VaultDeps = { ...b.deps, api: a.deps.api };
    await expect(unlock(stolen, sa.vault, { kind: 'passkey' })).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
  });

  it('서버가 다른 선거나 다른 위원의 보관분을 돌려주면 열지 않는다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const k1 = key('e-1', 0);
    const k2 = key('e-2', 1);
    await storeKey(a.deps, s.vault, s.unlocked, k1);
    await storeKey(a.deps, s.vault, s.unlocked, k2);
    const other = await a.deps.api.getEscrow('e-2');
    const evil: VaultDeps = { ...a.deps, api: { ...a.deps.api, getEscrow: async () => other } };
    await expect(openKey(evil, s.unlocked, k1)).rejects.toMatchObject({ reason: 'BROKEN' });
    // 겉의 이름표만 고쳐도 암호문이 묶여 있어 풀리지 않는다
    const relabeled: VaultDeps = {
      ...a.deps,
      api: {
        ...a.deps.api,
        getEscrow: async () => ({ ...other, electionId: 'e-1', index: 0, h: k1.h }),
      },
    };
    await expect(openKey(relabeled, s.unlocked, k1)).rejects.toMatchObject({ reason: 'WRONG_KEY' });
    const future: VaultDeps = {
      ...a.deps,
      api: {
        ...a.deps.api,
        getEscrow: async () => ({
          ...(await a.deps.api.getEscrow('e-1')),
          format: 'gpyo-trustee-escrow/v2',
        }),
      },
    };
    await expect(openKey(future, s.unlocked, k1)).rejects.toMatchObject({ reason: 'FORMAT' });
  });

  it('서버가 복구 문구의 공개키를 바꿔 놓으면 패스키로 확인할 때 알아챈다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const mallory = await setup(account(server, 'u-m'));
    const tampered: VaultInfo = {
      ...s.vault,
      phrase: { ...s.vault.phrase!, publicKey: mallory.vault.phrase!.publicKey },
    };
    await expect(unlock(a.deps, tampered, { kind: 'passkey' })).rejects.toMatchObject({
      reason: 'TAMPERED',
    });
    await expect(
      unlock(
        a.deps,
        { ...s.vault, phrase: { ...s.vault.phrase!, tag: null } },
        { kind: 'passkey' },
      ),
    ).rejects.toMatchObject({ reason: 'TAMPERED' });
  });

  it('PRF 를 쓸 수 없는 기기에서는 복구 문구만으로 맡기고 연다', async () => {
    for (const device of [fakeDevice({ prf: false }), fakeDevice({ known: false })]) {
      const server = fakeServer();
      const a = account(server, 'u-a', device);
      const s = await setup(a);
      expect(s.passkey).toBeNull();
      expect(s.vault.passkey).toBeNull();
      expect(s.vault.phrase?.tag).toBeNull();
      // 쓸모없는 패스키를 남기지 않는다
      expect(device.creds.size).toBe(0);
      expect(device.log.forgot.length).toBe(device.log.create);

      const k = key('e-1', 0);
      await storeKey(a.deps, s.vault, s.unlocked, k);
      expect(server.rows[0].passkey).toBeNull();
      const v = await a.deps.api.get();
      await expect(unlock(a.deps, v, { kind: 'passkey' })).rejects.toMatchObject({
        reason: 'NO_PASSKEY',
      });
      const u = await unlock(a.deps, v, { kind: 'phrase', words: s.words });
      expect(await openKey(a.deps, u, k)).toBe(k.x);
      // 패스키를 더하려 해도 이 기기에서는 안 된다. 바뀌는 것은 없다
      expect(await replacePasskey(a.deps, v, u)).toBeNull();
      expect((await a.deps.api.get()).passkey).toBeNull();

      // 나중에 PRF 가 되는 기기에서 패스키를 더한다: 가진 키를 패스키로도 감싼다
      const b = account(server, 'u-a');
      const added = await replacePasskey(
        b.deps,
        v,
        await unlock(b.deps, v, { kind: 'phrase', words: s.words }),
      );
      expect(added?.vault.passkey?.gen).toBe(1);
      expect(
        await openKey(b.deps, await unlock(b.deps, added!.vault, { kind: 'passkey' }), k),
      ).toBe(k.x);
      // 문구만 있던 계정은 지금 문구로 확인하고 문구를 바꾼다
    }
    const server = fakeServer();
    const a = account(server, 'u-a', fakeDevice({ prf: false }));
    const s = await setup(a);
    const k = key('e-1', 0);
    await storeKey(a.deps, s.vault, s.unlocked, k);
    const entropy = newPhraseEntropy();
    const done = await replacePhrase(a.deps, s.vault, s.unlocked, entropy);
    expect(done.vault.phrase?.gen).toBe(2);
    const words = (await encodePhrase(entropy)).join(' ');
    expect(
      await openKey(a.deps, await unlock(a.deps, done.vault, { kind: 'phrase', words }), k),
    ).toBe(k.x);
  });

  it('맡긴 것을 되받아 풀 수 없으면 맡기기가 실패한다(공개키를 내기 전에 알게 된다)', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const k = key('e-1', 0);
    // 서버가 받은 암호문을 망가뜨려 돌려준다
    const broken: VaultDeps = {
      ...a.deps,
      api: {
        ...a.deps.api,
        getEscrow: async (id, h) => {
          const b = await a.deps.api.getEscrow(id, h);
          return {
            ...b,
            passkey: { ...b.passkey!, ct: b.passkey!.ct.split('').reverse().join('') },
          };
        },
      },
    };
    await expect(storeKey(broken, s.vault, s.unlocked, k)).rejects.toMatchObject({
      reason: 'WRONG_KEY',
    });
    expect(server.rows[0].passkeyVerifiedAt).toBeNull();
  });
});

describe('문턱 방식의 비밀을 보관소에 맡기기', () => {
  const secretKey = async (electionId: string, index: number) => {
    const x = nodeRandom(32).toString('hex');
    return { electionId, index, x, h: await thresholdKeyId(x), kind: 'threshold' as const };
  };

  it('전원 방식의 비밀키와 똑같이 맡기고 되받아 풀어 보며, 서버에는 암호문만 간다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const k = await secretKey('e-1', 0);
    await storeKey(a.deps, s.vault, s.unlocked, k);
    expect(JSON.stringify([server.rows, [...server.vaults], server.puts])).not.toContain(k.x);
    expect(server.rows.map((r) => [!!r.passkeyVerifiedAt, r.h])).toEqual([[true, k.h]]);

    const v = await a.deps.api.get();
    const byPasskey = await unlock(a.deps, v, { kind: 'passkey' });
    expect(await openKey(a.deps, byPasskey, k)).toBe(k.x);
    const byPhrase = await unlock(a.deps, v, { kind: 'phrase', words: s.words });
    expect(await openKey(a.deps, byPhrase, k)).toBe(k.x);
  });

  it('문턱 방식의 비밀을 전원 방식의 비밀키로 꺼낼 수 없고, 그 반대도 안 된다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const th = await secretKey('e-1', 0);
    const all = key('e-2', 1);
    await storeKey(a.deps, s.vault, s.unlocked, th);
    await storeKey(a.deps, s.vault, s.unlocked, all);
    const u = await unlock(a.deps, await a.deps.api.get(), { kind: 'passkey' });
    await expect(
      openKey(a.deps, u, { electionId: th.electionId, index: th.index, h: th.h }),
    ).rejects.toMatchObject({ reason: 'KIND' });
    await expect(openKey(a.deps, u, { ...all, kind: 'threshold' })).rejects.toMatchObject({
      reason: 'KIND',
    });
    expect(await openKey(a.deps, u, all)).toBe(all.x);
  });

  it('패스키나 복구 문구를 바꿔 다시 감싸도 종류가 그대로다', async () => {
    const server = fakeServer();
    const a = account(server, 'u-a');
    const s = await setup(a);
    const th = await secretKey('e-1', 0);
    const all = key('e-2', 1);
    await storeKey(a.deps, s.vault, s.unlocked, th);
    await storeKey(a.deps, s.vault, s.unlocked, all);

    const entropy = newPhraseEntropy();
    const words = (await encodePhrase(entropy)).join(' ');
    const v = await a.deps.api.get();
    await replacePhrase(a.deps, v, await unlock(a.deps, v, { kind: 'passkey' }), entropy);
    const after = await a.deps.api.get();
    const byPhrase = await unlock(a.deps, after, { kind: 'phrase', words });
    expect(await openKey(a.deps, byPhrase, th)).toBe(th.x);
    expect(await openKey(a.deps, byPhrase, all)).toBe(all.x);
    await expect(openKey(a.deps, byPhrase, { ...all, kind: 'threshold' })).rejects.toMatchObject({
      reason: 'KIND',
    });
  });
});
