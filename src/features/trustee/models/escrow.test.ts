import { trusteeKeygen } from 'gpyo-crypto';
import { describe, expect, it } from 'vitest';

import { randomBytes, toB64u } from './bytes';
import {
  type EscrowContext,
  checkPhraseTag,
  expectKind,
  openWithPasskey,
  openWithPhrase,
  phraseKeyPair,
  phraseTag,
  publicKeyOf,
  thresholdKeyId,
  unwrapWithPasskey,
  unwrapWithPhrase,
  wrapForPhrase,
  wrapWithPasskey,
} from './escrow';

const make = (electionId = 'e-1', index = 0, userId = 'u-a') => {
  const k = trusteeKeygen(electionId, index);
  const ctx: EscrowContext = { userId, electionId, index, h: k.pub.h };
  return { x: k.x, ctx };
};

describe('보관분 감싸기와 풀기', () => {
  it('공개키는 gpyo-crypto 가 만든 것과 같게 계산된다', () => {
    for (let i = 0; i < 5; i++) {
      const k = trusteeKeygen('e', i);
      expect(publicKeyOf(k.x)).toBe(k.pub.h);
    }
    expect(() => publicKeyOf('00'.repeat(32))).toThrow();
    expect(() => publicKeyOf('ff'.repeat(32))).toThrow();
    expect(() => publicKeyOf('xyz')).toThrow();
  });

  it('패스키의 값으로 감싸고 같은 값으로만 푼다', async () => {
    const { x, ctx } = make();
    const prf = randomBytes(32);
    const w = await wrapWithPasskey(prf, ctx, x);
    expect(Object.keys(w).sort()).toEqual(['ct', 'iv', 'salt', 'v']);
    expect(w.v).toBe(1);
    // 서버가 받는 크기: 솔트 16, 논스 12, 암호문 32 + 태그 16 바이트
    expect([w.salt.length, w.iv.length, w.ct.length]).toEqual([22, 16, 64]);
    expect(JSON.stringify(w)).not.toContain(x);
    expect(await unwrapWithPasskey(prf, ctx, w)).toBe(x);
    await expect(unwrapWithPasskey(randomBytes(32), ctx, w)).rejects.toMatchObject({
      reason: 'WRONG_KEY',
    });
    await expect(unwrapWithPasskey(prf.slice(0, 16), ctx, w)).rejects.toMatchObject({
      reason: 'FORMAT',
    });
    // 같은 키를 다시 감싸면 솔트와 논스가 달라 암호문도 다르다
    const again = await wrapWithPasskey(prf, ctx, x);
    expect(again.ct).not.toBe(w.ct);
    expect(again.salt).not.toBe(w.salt);
  });

  it('다른 선거, 다른 위원, 다른 계정, 다른 공개키의 것으로 바꿔 끼우면 풀리지 않는다', async () => {
    const { x, ctx } = make('e-1', 0, 'u-a');
    const prf = randomBytes(32);
    const pair = await phraseKeyPair(randomBytes(32));
    const pw = await wrapWithPasskey(prf, ctx, x);
    const fw = await wrapForPhrase(pair.publicKey, ctx, x);
    const others: EscrowContext[] = [
      { ...ctx, electionId: 'e-2' },
      { ...ctx, index: 1 },
      { ...ctx, userId: 'u-b' },
      { ...ctx, h: trusteeKeygen('e-1', 0).pub.h },
    ];
    for (const other of others) {
      await expect(unwrapWithPasskey(prf, other, pw)).rejects.toMatchObject({
        reason: 'WRONG_KEY',
      });
      await expect(unwrapWithPhrase(pair, other, fw)).rejects.toMatchObject({
        reason: 'WRONG_KEY',
      });
    }
    expect(await unwrapWithPasskey(prf, ctx, pw)).toBe(x);
    expect(await unwrapWithPhrase(pair, ctx, fw)).toBe(x);
  });

  it('암호문을 한 글자라도 고치면 풀리지 않고, 모르는 판의 형식은 열지 않는다', async () => {
    const { x, ctx } = make();
    const prf = randomBytes(32);
    const pair = await phraseKeyPair(randomBytes(32));
    const pw = await wrapWithPasskey(prf, ctx, x);
    const fw = await wrapForPhrase(pair.publicKey, ctx, x);
    const flip = (s: string) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
    for (const bad of [
      { ...pw, ct: flip(pw.ct) },
      { ...pw, iv: flip(pw.iv) },
      { ...pw, salt: flip(pw.salt) },
    ])
      await expect(unwrapWithPasskey(prf, ctx, bad)).rejects.toMatchObject({ reason: 'WRONG_KEY' });
    for (const bad of [
      { ...fw, ct: flip(fw.ct) },
      { ...fw, iv: flip(fw.iv) },
      { ...fw, epk: toB64u(randomBytes(32)) },
    ])
      await expect(unwrapWithPhrase(pair, ctx, bad)).rejects.toMatchObject({ reason: 'WRONG_KEY' });
    await expect(unwrapWithPasskey(prf, ctx, { ...pw, v: 2 as 1 })).rejects.toMatchObject({
      reason: 'FORMAT',
    });
    await expect(unwrapWithPhrase(pair, ctx, { ...fw, v: 2 as 1 })).rejects.toMatchObject({
      reason: 'FORMAT',
    });
    await expect(unwrapWithPhrase(pair, ctx, null as unknown as typeof fw)).rejects.toMatchObject({
      reason: 'FORMAT',
    });
  });

  it('복구 문구는 공개키만으로 감싸고, 문구가 있어야 푼다', async () => {
    const { x, ctx } = make();
    const entropy = randomBytes(32);
    const pair = await phraseKeyPair(entropy);
    // 같은 문구면 같은 키 쌍
    expect(await phraseKeyPair(entropy)).toEqual(pair);
    const w = await wrapForPhrase(pair.publicKey, ctx, x);
    expect([w.epk.length, w.iv.length, w.ct.length]).toEqual([43, 16, 64]);
    expect(JSON.stringify(w)).not.toContain(x);
    expect(await unwrapWithPhrase(pair, ctx, w)).toBe(x);
    const other = await phraseKeyPair(randomBytes(32));
    await expect(unwrapWithPhrase(other, ctx, w)).rejects.toMatchObject({ reason: 'WRONG_KEY' });
  });

  it('공개키와 맞지 않는 비밀키는 감싸지 않는다', async () => {
    const { ctx } = make();
    const other = trusteeKeygen('e-1', 0);
    await expect(wrapWithPasskey(randomBytes(32), ctx, other.x)).rejects.toMatchObject({
      reason: 'MISMATCH',
    });
    const pair = await phraseKeyPair(randomBytes(32));
    await expect(wrapForPhrase(pair.publicKey, ctx, other.x)).rejects.toMatchObject({
      reason: 'MISMATCH',
    });
  });

  it('복구 문구 공개키의 인증값은 패스키, 계정, 공개키 가운데 하나만 달라도 맞지 않는다', async () => {
    const prf = randomBytes(32);
    const pair = await phraseKeyPair(randomBytes(32));
    const tag = await phraseTag(prf, 'u-a', pair.publicKey);
    await expect(checkPhraseTag(prf, 'u-a', pair.publicKey, tag)).resolves.toBeUndefined();
    const swapped = (await phraseKeyPair(randomBytes(32))).publicKey;
    await expect(checkPhraseTag(prf, 'u-a', swapped, tag)).rejects.toMatchObject({
      reason: 'TAMPERED',
    });
    await expect(checkPhraseTag(prf, 'u-b', pair.publicKey, tag)).rejects.toMatchObject({
      reason: 'TAMPERED',
    });
    await expect(checkPhraseTag(randomBytes(32), 'u-a', pair.publicKey, tag)).rejects.toMatchObject(
      {
        reason: 'TAMPERED',
      },
    );
    await expect(checkPhraseTag(prf, 'u-a', pair.publicKey, null)).rejects.toMatchObject({
      reason: 'TAMPERED',
    });
  });
});

describe('문턱 방식의 비밀을 맡길 때의 표시', () => {
  const secret = 'ab'.repeat(32);
  const ctxOf = async (s: string): Promise<EscrowContext> => ({
    userId: 'u-a',
    electionId: 'e-th',
    index: 1,
    h: await thresholdKeyId(s),
  });

  it('식별값은 비밀에서만 나오고, 비밀을 드러내지 않는다', async () => {
    const id = await thresholdKeyId(secret);
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).not.toBe(secret);
    expect(await thresholdKeyId(secret)).toBe(id);
    expect(await thresholdKeyId('cd'.repeat(32))).not.toBe(id);
    await expect(thresholdKeyId('xyz')).rejects.toThrow();
  });

  it('표시를 붙여 감싸고, 풀면 문턱 방식의 비밀로만 읽힌다', async () => {
    const ctx = await ctxOf(secret);
    const prf = randomBytes(32);
    const pair = await phraseKeyPair(randomBytes(32));
    const pw = await wrapWithPasskey(prf, ctx, { kind: 'threshold', x: secret });
    const rw = await wrapForPhrase(pair.publicKey, ctx, { kind: 'threshold', x: secret });
    // 머리 6바이트가 붙어 암호문이 전원 방식(64자)보다 길다
    expect(pw.ct.length).toBe(72);
    expect(JSON.stringify([pw, rw])).not.toContain(secret);

    expect(await openWithPasskey(prf, ctx, pw)).toEqual({ kind: 'threshold', x: secret });
    expect(await openWithPhrase(pair, ctx, rw)).toEqual({ kind: 'threshold', x: secret });
    expect(await unwrapWithPasskey(prf, ctx, pw, 'threshold')).toBe(secret);
    expect(await unwrapWithPhrase(pair, ctx, rw, 'threshold')).toBe(secret);
    // 전원 방식의 비밀키로 읽으려 하면 거절한다
    await expect(unwrapWithPasskey(prf, ctx, pw)).rejects.toMatchObject({ reason: 'KIND' });
    await expect(unwrapWithPhrase(pair, ctx, rw)).rejects.toMatchObject({ reason: 'KIND' });
  });

  it('전원 방식의 비밀키는 예전 그대로 32바이트로 감싸고, 문턱 방식의 비밀로는 읽히지 않는다', async () => {
    const { x, ctx } = make();
    const prf = randomBytes(32);
    const w = await wrapWithPasskey(prf, ctx, x);
    expect(w.ct.length).toBe(64);
    expect(await openWithPasskey(prf, ctx, w)).toEqual({ kind: 'scalar', x });
    await expect(unwrapWithPasskey(prf, ctx, w, 'threshold')).rejects.toMatchObject({
      reason: 'KIND',
    });
    expect(() => expectKind({ kind: 'scalar', x }, 'threshold')).toThrow();
    expect(expectKind({ kind: 'scalar', x }, 'scalar')).toBe(x);
  });

  it('표시만 바꿔 같은 값을 다른 종류로 맡길 수 없다: 식별값이 맞지 않는다', async () => {
    const { x, ctx } = make();
    const prf = randomBytes(32);
    // 전원 방식의 공개키를 식별값으로 둔 채 문턱 방식이라고 감싸면 감싸는 쪽에서 거절한다
    await expect(wrapWithPasskey(prf, ctx, { kind: 'threshold', x })).rejects.toBeTruthy();
    // 문턱 방식의 식별값을 둔 채 전원 방식의 비밀키라고 감싸는 것도 마찬가지다
    await expect(wrapWithPasskey(prf, await ctxOf(secret), secret)).rejects.toBeTruthy();
  });
});
