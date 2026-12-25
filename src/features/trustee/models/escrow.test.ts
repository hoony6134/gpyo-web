import { trusteeKeygen } from 'gpyo-crypto';
import { describe, expect, it } from 'vitest';

import { randomBytes, toB64u } from './bytes';
import {
  type EscrowContext,
  checkPhraseTag,
  phraseKeyPair,
  phraseTag,
  publicKeyOf,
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
