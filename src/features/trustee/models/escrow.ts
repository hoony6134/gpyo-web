import { x25519 } from '@noble/curves/ed25519.js';
import { ristretto } from 'gpyo-crypto';

import { bytesToHex, hexToBytes } from '@/common/utils';

import { buf, concat, equalBytes, fromB64u, randomBytes, toB64u, utf8 } from './bytes';

/**
 * 개표 위원 비밀키의 보관분(서버에 맡기는 암호문).
 *
 * 잠금 수단은 계정마다 둘이다. 선거마다 새로 만들지 않는다.
 *   - 패스키: WebAuthn PRF 확장이 내주는 32바이트. 같은 패스키와 같은 입력이면 늘 같은 값이 나온다.
 *   - 복구 문구: 무작위 256비트. 여기서 X25519 키 쌍을 만들고, 공개키만 서버에 둔다.
 *     공개키로 감싸므로 새 선거의 키를 맡길 때 문구를 다시 칠 필요가 없다. 풀 때만 문구가 있어야 한다.
 * 선거와 위원 번호는 키 유도(HKDF info)와 AAD 에 들어가므로, 한 선거의 암호문을 다른 선거·다른 위원·다른 계정의 것으로
 * 바꿔 끼우면 풀리지 않는다. 암호 연산은 WebCrypto(HKDF-SHA-256, AES-256-GCM, HMAC)와 @noble/curves(X25519)만 쓴다.
 * 비밀키, PRF 출력, 복구 문구는 어디에도 저장하지 않는다.
 */
export const ESCROW_FORMAT = 'gpyo-trustee-escrow/v1';
const VAULT_DOMAIN = 'gpyo-key-vault/v1';

export type PasskeyWrap = { v: 1; salt: string; iv: string; ct: string };
export type PhraseWrap = { v: 1; epk: string; iv: string; ct: string };

/** 이 보관분이 누구의, 어느 선거의, 몇 번째 위원의, 어느 공개키의 것인지 */
export type EscrowContext = { userId: string; electionId: string; index: number; h: string };

export class EscrowError extends Error {
  constructor(
    readonly reason: 'FORMAT' | 'WRONG_KEY' | 'MISMATCH' | 'TAMPERED',
    message: string,
  ) {
    super(message);
    this.name = 'EscrowError';
  }
}

const subtle = () => globalThis.crypto.subtle;
const SCALAR = /^[0-9a-f]{64}$/;

const label = (kind: 'passkey' | 'phrase', c: EscrowContext) =>
  utf8(JSON.stringify([ESCROW_FORMAT, kind, c.userId, c.electionId, c.index, c.h]));

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array): Promise<Uint8Array> {
  const key = await subtle().importKey('raw', buf(ikm), 'HKDF', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: buf(salt), info: buf(info) },
    key,
    256,
  );
  return new Uint8Array(bits);
}

async function seal(key: Uint8Array, aad: Uint8Array, plain: Uint8Array) {
  const iv = randomBytes(12);
  const k = await subtle().importKey('raw', buf(key), 'AES-GCM', false, ['encrypt']);
  const ct = await subtle().encrypt(
    { name: 'AES-GCM', iv: buf(iv), additionalData: buf(aad) },
    k,
    buf(plain),
  );
  return { iv: toB64u(iv), ct: toB64u(new Uint8Array(ct)) };
}

async function open(key: Uint8Array, aad: Uint8Array, iv: string, ct: string): Promise<Uint8Array> {
  const k = await subtle().importKey('raw', buf(key), 'AES-GCM', false, ['decrypt']);
  try {
    return new Uint8Array(
      await subtle().decrypt(
        { name: 'AES-GCM', iv: buf(fromB64u(iv)), additionalData: buf(aad) },
        k,
        buf(fromB64u(ct)),
      ),
    );
  } catch {
    throw new EscrowError(
      'WRONG_KEY',
      '맡겨 둔 키를 열지 못했어요. 이 계정과 이 선거의 것이 맞는지, 잠금 수단이 바뀌지 않았는지 확인해 주세요.',
    );
  }
}

function checkVersion(w: { v?: unknown } | null | undefined): void {
  if (!w || typeof w !== 'object' || w.v !== 1)
    throw new EscrowError(
      'FORMAT',
      '이 앱이 모르는 형식으로 맡겨 둔 키예요. 앱을 새로 고친 뒤 다시 해 주세요.',
    );
}

/** 비밀키 x 의 공개키 (gpyo-crypto 의 군 연산) */
export function publicKeyOf(x: string): string {
  if (!SCALAR.test(x)) throw new EscrowError('FORMAT', '비밀키의 모양이 올바르지 않아요.');
  const k = BigInt('0x' + x);
  if (k === 0n || k >= ristretto.q)
    throw new EscrowError('FORMAT', '비밀키의 모양이 올바르지 않아요.');
  return bytesToHex(ristretto.enc(ristretto.exp(ristretto.g, k)));
}

function plainOf(x: string, c: EscrowContext): Uint8Array {
  if (publicKeyOf(x) !== c.h) throw new EscrowError('MISMATCH', '비밀키가 공개키와 맞지 않아요.');
  return hexToBytes(x);
}

function keyOf(plain: Uint8Array, c: EscrowContext): string {
  if (plain.length !== 32) throw new EscrowError('FORMAT', '맡겨 둔 키의 길이가 올바르지 않아요.');
  const x = bytesToHex(plain);
  if (publicKeyOf(x) !== c.h)
    throw new EscrowError('MISMATCH', '맡겨 둔 키가 등록된 공개키와 맞지 않아요.');
  return x;
}

// ── 패스키 ──

const need32 = (b: Uint8Array, what: string) => {
  if (b.length !== 32) throw new EscrowError('FORMAT', `${what}의 길이가 올바르지 않아요.`);
};

/** 패스키의 PRF 출력으로 감싼다. */
export async function wrapWithPasskey(
  prf: Uint8Array,
  c: EscrowContext,
  x: string,
): Promise<PasskeyWrap> {
  need32(prf, '패스키가 내준 값');
  const plain = plainOf(x, c);
  const salt = randomBytes(16);
  const key = await hkdf(prf, salt, label('passkey', c));
  return { v: 1, salt: toB64u(salt), ...(await seal(key, label('passkey', c), plain)) };
}

export async function unwrapWithPasskey(
  prf: Uint8Array,
  c: EscrowContext,
  w: PasskeyWrap,
): Promise<string> {
  checkVersion(w);
  need32(prf, '패스키가 내준 값');
  const key = await hkdf(prf, fromB64u(w.salt), label('passkey', c));
  return keyOf(await open(key, label('passkey', c), w.iv, w.ct), c);
}

// ── 복구 문구 ──

export type PhraseKeyPair = { secretKey: Uint8Array; publicKey: Uint8Array };

/** 복구 문구의 256비트에서 X25519 키 쌍을 만든다. 같은 문구면 늘 같은 키다. */
export async function phraseKeyPair(entropy: Uint8Array): Promise<PhraseKeyPair> {
  need32(entropy, '복구 문구의 비밀');
  const secretKey = await hkdf(entropy, utf8(VAULT_DOMAIN), utf8('phrase/x25519'));
  return { secretKey, publicKey: x25519.getPublicKey(secretKey) };
}

async function phraseKey(shared: Uint8Array, epk: Uint8Array, pk: Uint8Array, c: EscrowContext) {
  return hkdf(shared, concat(epk, pk), label('phrase', c));
}

/** 복구 문구의 공개키로 감싼다(일회용 키와의 X25519 합의 → HKDF → AES-GCM). 문구가 없어도 감쌀 수 있다. */
export async function wrapForPhrase(
  publicKey: Uint8Array,
  c: EscrowContext,
  x: string,
): Promise<PhraseWrap> {
  need32(publicKey, '복구 문구의 공개키');
  const plain = plainOf(x, c);
  const esk = x25519.utils.randomSecretKey();
  const epk = x25519.getPublicKey(esk);
  const key = await phraseKey(x25519.getSharedSecret(esk, publicKey), epk, publicKey, c);
  return { v: 1, epk: toB64u(epk), ...(await seal(key, label('phrase', c), plain)) };
}

export async function unwrapWithPhrase(
  pair: PhraseKeyPair,
  c: EscrowContext,
  w: PhraseWrap,
): Promise<string> {
  checkVersion(w);
  const epk = fromB64u(w.epk);
  need32(epk, '보관분의 일회용 공개키');
  let shared: Uint8Array;
  try {
    shared = x25519.getSharedSecret(pair.secretKey, epk);
  } catch {
    throw new EscrowError('FORMAT', '맡겨 둔 키의 모양이 올바르지 않아요.');
  }
  const key = await phraseKey(shared, epk, pair.publicKey, c);
  return keyOf(await open(key, label('phrase', c), w.iv, w.ct), c);
}

/**
 * 패스키로 만든, 복구 문구 공개키의 인증값. 서버에 함께 맡긴다.
 * 서버가 공개키를 제 것으로 바꿔 놓으면 다음에 맡기는 키가 서버에 열리므로, 감싸기 전에 이 값으로 확인한다.
 */
export async function phraseTag(
  prf: Uint8Array,
  userId: string,
  publicKey: Uint8Array,
): Promise<string> {
  need32(prf, '패스키가 내준 값');
  const key = await hkdf(prf, utf8(VAULT_DOMAIN), utf8('phrase/tag'));
  const k = await subtle().importKey('raw', buf(key), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const msg = concat(utf8(JSON.stringify([VAULT_DOMAIN, 'phrase-public-key', userId])), publicKey);
  return toB64u(new Uint8Array(await subtle().sign('HMAC', k, buf(msg))));
}

export async function checkPhraseTag(
  prf: Uint8Array,
  userId: string,
  publicKey: Uint8Array,
  tag: string | null,
): Promise<void> {
  const want = fromB64u(await phraseTag(prf, userId, publicKey));
  let got: Uint8Array;
  try {
    got = fromB64u(tag ?? '');
  } catch {
    got = new Uint8Array();
  }
  if (!equalBytes(want, got))
    throw new EscrowError(
      'TAMPERED',
      '서버가 알려 준 복구 문구 정보가 내가 등록한 것과 달라요. 키를 맡기지 않았어요. 관리자에게 알려 주세요.',
    );
}
