import { fromB64u, toB64u, utf8 } from './bytes';
import {
  ESCROW_FORMAT,
  EscrowError,
  type EscrowContext,
  type KeyKind,
  type PasskeyWrap,
  type PhraseKeyPair,
  type PhraseWrap,
  type TaggedKey,
  checkPhraseTag,
  expectKind,
  openWithPasskey,
  openWithPhrase,
  phraseKeyPair,
  phraseTag,
  wrapForPhrase,
  wrapWithPasskey,
} from './escrow';
import { type NewPasskey, type PasskeyProvider, assertPasskey, registerPasskey } from './passkey';
import { decodePhrase } from './phrase';
import { type EscrowBlob, type VaultApi, type VaultInfo } from './vault-api';

/**
 * 키 보관소의 흐름. 화면과 떨어뜨려 두어, 가짜 패스키와 가짜 서버로 처음부터 끝까지 시험할 수 있다.
 * 지키는 것:
 *   - 맡긴 뒤에는 서버에서 되받아 실제로 풀어 본다. 풀리지 않으면 공개키를 내지 않는다.
 *   - 잠금 수단을 바꿀 때는 가진 보관분을 전부 먼저 풀고, 전부 다시 감싸 한 번에 낸다. 하나라도 풀리지 않으면 아무것도 바꾸지 않는다.
 *   - 계정에 패스키가 이미 있으면 새로 만들지 않는다(바꾸기는 따로 있다).
 */
export type VaultDeps = {
  api: VaultApi;
  passkeys: PasskeyProvider;
  /** 패스키의 rpId. 이 사이트의 호스트 이름 */
  rpId: string;
  user: { id: string; name: string; studentId?: string | null };
};

/** 잠금을 푼 상태. 메모리에만 둔다. */
export type Unlocked =
  | { via: 'passkey'; prf: Uint8Array; phrasePublicKey: Uint8Array }
  | { via: 'phrase'; pair: PhraseKeyPair };

export type UnlockMethod = { kind: 'passkey' } | { kind: 'phrase'; words: string };

export class VaultError extends Error {
  constructor(
    readonly reason:
      'NOT_SET' | 'WRONG_PHRASE' | 'NEED_PASSKEY' | 'NO_PASSKEY' | 'NO_PRF' | 'BROKEN',
    message: string,
  ) {
    super(message);
    this.name = 'VaultError';
  }
}

const expectOf = (v: VaultInfo) => ({
  passkeyGen: v.passkey?.gen ?? 0,
  phraseGen: v.phrase?.gen ?? 0,
});
const passkeyUser = (d: VaultDeps) => ({
  id: utf8(d.user.id),
  name: d.user.studentId ? `${d.user.name} (${d.user.studentId})` : d.user.name,
  displayName: d.user.name,
});

/** 이 계정의 패스키를 만든다. PRF 를 쓸 수 없으면 null. 이미 등록돼 있으면 만들지 않는다. */
export async function createAccountPasskey(d: VaultDeps, v: VaultInfo): Promise<NewPasskey | null> {
  if (v.passkey)
    throw new VaultError(
      'BROKEN',
      '이 계정에는 이미 패스키가 있어요. 패스키는 계정에 하나만 둬요.',
    );
  return registerPasskey(d.passkeys, { rpId: d.rpId, user: passkeyUser(d) });
}

/** 처음 준비: 복구 문구(와, 되는 기기라면 패스키)를 등록한다. */
export async function initVault(
  d: VaultDeps,
  v: VaultInfo,
  o: { passkey: NewPasskey | null; entropy: Uint8Array },
): Promise<{ vault: VaultInfo; unlocked: Unlocked }> {
  if (v.phrase) throw new VaultError('BROKEN', '이미 키 보관을 준비한 계정이에요.');
  const pair = await phraseKeyPair(o.entropy);
  const vault = await d.api.put({
    expect: expectOf(v),
    phrase: { publicKey: toB64u(pair.publicKey) },
    ...(o.passkey
      ? {
          passkey: {
            credentialId: toB64u(o.passkey.credentialId),
            prfSalt: toB64u(o.passkey.prfSalt),
          },
          phraseTag: await phraseTag(o.passkey.prf, d.user.id, pair.publicKey),
        }
      : {}),
    escrows: [],
  });
  return {
    vault,
    unlocked: o.passkey
      ? { via: 'passkey', prf: o.passkey.prf, phrasePublicKey: pair.publicKey }
      : { via: 'phrase', pair },
  };
}

/** 패스키나 복구 문구로 잠금을 푼다. 서버가 알려 준 공개 정보가 내 것과 맞는지도 여기서 확인한다. */
export async function unlock(d: VaultDeps, v: VaultInfo, m: UnlockMethod): Promise<Unlocked> {
  if (!v.phrase) throw new VaultError('NOT_SET', '먼저 키 보관을 준비해 주세요.');
  const phrasePublicKey = fromB64u(v.phrase.publicKey);
  if (m.kind === 'passkey') {
    if (!v.passkey)
      throw new VaultError('NO_PASSKEY', '이 계정에는 패스키가 없어요. 복구 문구를 써 주세요.');
    const prf = await assertPasskey(d.passkeys, {
      rpId: d.rpId,
      credentialId: fromB64u(v.passkey.credentialId),
      prfSalt: fromB64u(v.passkey.prfSalt),
    });
    await checkPhraseTag(prf, d.user.id, phrasePublicKey, v.phrase.tag);
    return { via: 'passkey', prf, phrasePublicKey };
  }
  const pair = await phraseKeyPair(await decodePhrase(m.words));
  if (toB64u(pair.publicKey) !== v.phrase.publicKey)
    throw new VaultError(
      'WRONG_PHRASE',
      '이 계정의 복구 문구가 아니에요. 문구를 바꾼 적이 있다면 가장 나중 것을 써 주세요.',
    );
  return { via: 'phrase', pair };
}

const ctxOf = (
  d: VaultDeps,
  b: { electionId: string; index: number; h: string },
): EscrowContext => ({
  userId: d.user.id,
  electionId: b.electionId,
  index: b.index,
  h: b.h,
});

async function openBlob(d: VaultDeps, u: Unlocked, b: EscrowBlob): Promise<TaggedKey> {
  if (b.format !== ESCROW_FORMAT)
    throw new EscrowError(
      'FORMAT',
      '이 앱이 모르는 형식으로 맡겨 둔 키예요. 앱을 새로 고친 뒤 다시 해 주세요.',
    );
  if (u.via === 'phrase') return openWithPhrase(u.pair, ctxOf(d, b), b.phrase);
  if (!b.passkey)
    throw new VaultError('BROKEN', '이 키는 패스키로 감싸 두지 않았어요. 복구 문구를 써 주세요.');
  return openWithPasskey(u.prf, ctxOf(d, b), b.passkey);
}

/**
 * 맡겨 둔 키를 받아 실제로 풀고, 공개키(문턱 방식이면 비밀의 식별값)와 맞는지 확인한다. 풀리면 확인 시각을 남긴다.
 * kind 를 주지 않으면 전원 방식의 비밀키를 기대한다. 안에 든 것이 다른 종류면 내주지 않는다.
 */
export async function openKey(
  d: VaultDeps,
  u: Unlocked,
  o: { electionId: string; index: number; h: string; kind?: KeyKind },
): Promise<string> {
  const blob = await d.api.getEscrow(o.electionId, o.h);
  if (blob.electionId !== o.electionId || blob.index !== o.index || blob.h !== o.h)
    throw new VaultError('BROKEN', '서버가 다른 선거나 다른 위원의 보관분을 돌려줬어요.');
  const x = expectKind(await openBlob(d, u, blob), o.kind ?? 'scalar');
  await d.api.markVerified(o.electionId, { h: o.h, factor: u.via });
  return x;
}

/**
 * 새 키를 등록된 수단 전부로 감싸 맡긴 뒤, 되받아 풀어 본다.
 * 패스키가 있는 계정은 패스키로 잠금을 푼 상태여야 한다(패스키로도 감싸야 하므로).
 */
export async function storeKey(
  d: VaultDeps,
  v: VaultInfo,
  u: Unlocked,
  key: { electionId: string; index: number; x: string; h: string; kind?: KeyKind },
): Promise<void> {
  if (!v.phrase) throw new VaultError('NOT_SET', '먼저 키 보관을 준비해 주세요.');
  if (v.passkey && u.via !== 'passkey')
    throw new VaultError('NEED_PASSKEY', '새 키를 맡기려면 패스키로 확인해야 해요.');
  const c = ctxOf(d, key);
  const secret: TaggedKey = { kind: key.kind ?? 'scalar', x: key.x };
  const phrasePublicKey = u.via === 'passkey' ? u.phrasePublicKey : u.pair.publicKey;
  await d.api.putEscrow(key.electionId, {
    expect: expectOf(v),
    h: key.h,
    phrase: await wrapForPhrase(phrasePublicKey, c, secret),
    ...(u.via === 'passkey' ? { passkey: await wrapWithPasskey(u.prf, c, secret) } : {}),
  });
  // 서버에 실제로 들어간 것을 되받아 풀어 본다
  if ((await openKey(d, u, key)) !== key.x)
    throw new VaultError('BROKEN', '맡긴 키를 되받아 보니 달라요. 다시 해 주세요.');
}

type Rewrapped = { electionId: string; h: string; passkey?: PasskeyWrap; phrase?: PhraseWrap };

/** 가진 보관분을 전부 푼다. 하나라도 풀리지 않으면 멈춘다. */
async function openAll(d: VaultDeps, v: VaultInfo, u: Unlocked) {
  const blobs = await d.api.allEscrows();
  const opened: { blob: EscrowBlob; x: TaggedKey }[] = [];
  for (const blob of blobs) {
    try {
      opened.push({ blob, x: await openBlob(d, u, blob) });
    } catch (e) {
      const title =
        v.escrows.find((s) => s.electionId === blob.electionId)?.title ?? blob.electionId;
      throw new VaultError(
        'BROKEN',
        `"${title}"의 키를 열지 못해서 아무것도 바꾸지 않았어요. ${e instanceof Error ? e.message : ''}`.trim(),
      );
    }
  }
  return opened;
}

/**
 * 패스키를 바꾼다(없던 계정에는 더한다). 지금 패스키나 복구 문구로 먼저 잠금을 풀어야 한다.
 * 가진 키를 전부 새 패스키로 다시 감싸 한 번에 낸다. PRF 를 쓸 수 없는 기기면 null 을 돌려주고 아무것도 바꾸지 않는다.
 */
export async function replacePasskey(
  d: VaultDeps,
  v: VaultInfo,
  u: Unlocked,
): Promise<{ vault: VaultInfo; unlocked: Unlocked } | null> {
  if (!v.phrase) throw new VaultError('NOT_SET', '먼저 키 보관을 준비해 주세요.');
  const phrasePublicKey = u.via === 'passkey' ? u.phrasePublicKey : u.pair.publicKey;
  // 새 패스키를 만들기 전에 전부 풀어 둔다: 같은 기기에서는 새 패스키가 옛것을 덮어쓴다
  const opened = await openAll(d, v, u);
  const made = await registerPasskey(d.passkeys, { rpId: d.rpId, user: passkeyUser(d) });
  if (!made) return null;
  const escrows: Rewrapped[] = [];
  for (const { blob, x } of opened)
    escrows.push({
      electionId: blob.electionId,
      h: blob.h,
      passkey: await wrapWithPasskey(made.prf, ctxOf(d, blob), x),
    });
  const vault = await d.api.put({
    expect: expectOf(v),
    passkey: { credentialId: toB64u(made.credentialId), prfSalt: toB64u(made.prfSalt) },
    phraseTag: await phraseTag(made.prf, d.user.id, phrasePublicKey),
    escrows,
  });
  return { vault, unlocked: { via: 'passkey', prf: made.prf, phrasePublicKey } };
}

/**
 * 복구 문구를 바꾼다. 패스키가 있는 계정은 패스키로, 없는 계정은 지금 문구로 잠금을 풀어야 한다.
 * 가진 키를 전부 새 문구의 공개키로 다시 감싸 한 번에 낸다.
 */
export async function replacePhrase(
  d: VaultDeps,
  v: VaultInfo,
  u: Unlocked,
  entropy: Uint8Array,
): Promise<{ vault: VaultInfo; unlocked: Unlocked }> {
  if (!v.phrase) throw new VaultError('NOT_SET', '먼저 키 보관을 준비해 주세요.');
  if (v.passkey && u.via !== 'passkey')
    throw new VaultError('NEED_PASSKEY', '복구 문구를 바꾸려면 패스키로 확인해야 해요.');
  const opened = await openAll(d, v, u);
  const pair = await phraseKeyPair(entropy);
  const escrows: Rewrapped[] = [];
  for (const { blob, x } of opened)
    escrows.push({
      electionId: blob.electionId,
      h: blob.h,
      phrase: await wrapForPhrase(pair.publicKey, ctxOf(d, blob), x),
    });
  const vault = await d.api.put({
    expect: expectOf(v),
    phrase: { publicKey: toB64u(pair.publicKey) },
    ...(u.via === 'passkey'
      ? { phraseTag: await phraseTag(u.prf, d.user.id, pair.publicKey) }
      : {}),
    escrows,
  });
  return {
    vault,
    unlocked:
      u.via === 'passkey'
        ? { via: 'passkey', prf: u.prf, phrasePublicKey: pair.publicKey }
        : { via: 'phrase', pair },
  };
}
