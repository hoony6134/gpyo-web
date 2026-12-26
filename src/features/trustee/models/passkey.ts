import { buf, randomBytes } from './bytes';

/**
 * 패스키(WebAuthn)에서 PRF 확장으로 비밀값을 얻는다.
 * 패스키는 서버 로그인에 쓰지 않는다. 이 기기에서 키를 감싸고 푸는 비밀값의 출처일 뿐이다.
 * rpId 는 이 사이트의 호스트 이름이므로, 다른 사이트(피싱)에서는 같은 패스키가 나오지 않는다.
 * 여기를 인터페이스로 둔 것은 시험에서 가짜로 바꿔 끼우기 위해서다.
 */
export type PasskeyProvider = {
  /** PRF 를 쓸 수 있는지 미리 알 수 있으면 알려 준다. 모르면 null (만들어 봐야 안다). */
  prfSupport: () => Promise<boolean | null>;
  create: (o: {
    rpId: string;
    user: { id: Uint8Array; name: string; displayName: string };
    prfSalt: Uint8Array;
    exclude: Uint8Array[];
  }) => Promise<{ credentialId: Uint8Array; prfEnabled: boolean; prf: Uint8Array | null }>;
  get: (o: {
    rpId: string;
    credentialId: Uint8Array;
    prfSalt: Uint8Array;
  }) => Promise<{ prf: Uint8Array | null }>;
  /** 쓸 수 없게 된 패스키를 비밀번호 관리자에서 지워 달라고 알린다(되는 브라우저에서만). */
  forget: (o: { rpId: string; credentialId: Uint8Array }) => Promise<void>;
};

export class PasskeyError extends Error {
  constructor(
    readonly reason: 'CANCELLED' | 'EXISTS' | 'UNAVAILABLE' | 'NO_PRF',
    message: string,
  ) {
    super(message);
    this.name = 'PasskeyError';
  }
}

type PrfResults = { enabled?: boolean; results?: { first?: BufferSource } };
const bytesOf = (v: BufferSource | undefined): Uint8Array | null =>
  !v
    ? null
    : v instanceof ArrayBuffer
      ? new Uint8Array(v)
      : new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();

function translate(e: unknown): Error {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError')
    return new PasskeyError('CANCELLED', '패스키 확인을 취소했거나 시간이 지났어요.');
  if (name === 'InvalidStateError')
    return new PasskeyError('EXISTS', '이 기기에는 이미 전자투표시스템 패스키가 있어요.');
  if (name === 'NotSupportedError' || name === 'SecurityError')
    return new PasskeyError('UNAVAILABLE', '이 브라우저에서는 패스키를 쓸 수 없어요.');
  return e instanceof Error ? e : new Error('패스키를 쓰지 못했어요.');
}

const b64u = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** 브라우저의 WebAuthn. */
export const browserPasskeys: PasskeyProvider = {
  async prfSupport() {
    const PKC = globalThis.PublicKeyCredential as
      | (typeof PublicKeyCredential & {
          getClientCapabilities?: () => Promise<Record<string, boolean>>;
        })
      | undefined;
    if (!PKC || !globalThis.navigator?.credentials) return false;
    try {
      const caps = await PKC.getClientCapabilities?.();
      if (caps && typeof caps['extension:prf'] === 'boolean' && !caps['extension:prf'])
        return false;
    } catch {
      // 알 수 없으면 만들어 보고 판단한다
    }
    return null;
  },

  async create({ rpId, user, prfSalt, exclude }) {
    let cred: Credential | null;
    try {
      cred = await navigator.credentials.create({
        publicKey: {
          challenge: buf(randomBytes(32)), // 서버 인증에 쓰지 않으므로 검증할 곳이 없다
          rp: { id: rpId, name: '전자투표시스템' },
          user: { id: buf(user.id), name: user.name, displayName: user.displayName },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          excludeCredentials: exclude.map((id) => ({ type: 'public-key' as const, id: buf(id) })),
          attestation: 'none',
          extensions: {
            prf: { eval: { first: buf(prfSalt) } },
          } as AuthenticationExtensionsClientInputs,
        },
      });
    } catch (e) {
      throw translate(e);
    }
    if (!(cred instanceof PublicKeyCredential))
      throw new PasskeyError('UNAVAILABLE', '패스키를 만들지 못했어요.');
    const prf = (cred.getClientExtensionResults() as { prf?: PrfResults }).prf;
    return {
      credentialId: new Uint8Array(cred.rawId),
      prfEnabled: prf?.enabled === true || !!prf?.results?.first,
      prf: bytesOf(prf?.results?.first),
    };
  },

  async get({ rpId, credentialId, prfSalt }) {
    let cred: Credential | null;
    try {
      cred = await navigator.credentials.get({
        publicKey: {
          challenge: buf(randomBytes(32)),
          rpId,
          userVerification: 'required',
          allowCredentials: [{ type: 'public-key', id: buf(credentialId) }],
          extensions: {
            prf: { eval: { first: buf(prfSalt) } },
          } as AuthenticationExtensionsClientInputs,
        },
      });
    } catch (e) {
      throw translate(e);
    }
    if (!(cred instanceof PublicKeyCredential))
      throw new PasskeyError('UNAVAILABLE', '패스키를 확인하지 못했어요.');
    const prf = (cred.getClientExtensionResults() as { prf?: PrfResults }).prf;
    return { prf: bytesOf(prf?.results?.first) };
  },

  async forget({ rpId, credentialId }) {
    const PKC = globalThis.PublicKeyCredential as
      | (typeof PublicKeyCredential & {
          signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void>;
        })
      | undefined;
    try {
      await PKC?.signalUnknownCredential?.({ rpId, credentialId: b64u(credentialId) });
    } catch {
      // 지우지 못해도 해가 없다: 그 패스키로는 아무것도 열리지 않는다
    }
  },
};

/** 패스키를 만들지 못한 까닭. BROWSER: 브라우저가 지원하지 않음. AUTHENTICATOR: 고른 저장 위치가 지원하지 않음. */
export type PasskeyRefusal = 'BROWSER' | 'AUTHENTICATOR';
let lastRefusal: PasskeyRefusal | null = null;
/** 가장 최근에 패스키를 만들지 못한 까닭. 화면에서 안내를 고르는 데 쓴다. */
export const lastPasskeyRefusal = () => lastRefusal;
const refuse = (why: PasskeyRefusal) => {
  lastRefusal = why;
  return null;
};

export type NewPasskey = { credentialId: Uint8Array; prfSalt: Uint8Array; prf: Uint8Array };

/**
 * 계정의 패스키를 만들고 PRF 값을 얻는다. PRF 를 쓸 수 없는 기기·브라우저면 null 을 돌려준다(복구 문구만 쓴다).
 * 만들 때 값을 주지 않는 인증기가 많아서, 그러면 바로 한 번 더 확인해 값을 받는다.
 */
export async function registerPasskey(
  p: PasskeyProvider,
  o: {
    rpId: string;
    user: { id: Uint8Array; name: string; displayName: string };
    exclude?: Uint8Array[];
  },
): Promise<NewPasskey | null> {
  lastRefusal = null;
  if ((await p.prfSupport()) === false) return refuse('BROWSER');
  const prfSalt = randomBytes(32);
  let made: Awaited<ReturnType<PasskeyProvider['create']>>;
  try {
    made = await p.create({ ...o, prfSalt, exclude: o.exclude ?? [] });
  } catch (e) {
    if (e instanceof PasskeyError && e.reason === 'UNAVAILABLE') return refuse('BROWSER');
    throw e;
  }
  const { credentialId } = made;
  // 만들 때 "된다"고 알려 주지 않는 인증기도 있어서, 값을 못 받았으면 한 번 더 확인해 직접 받아 본다.
  let prf = made.prf;
  if (!prf) {
    try {
      prf = (await p.get({ rpId: o.rpId, credentialId, prfSalt })).prf;
    } catch (e) {
      if (made.prfEnabled) throw e;
      prf = null;
    }
  }
  if (!prf || prf.length !== 32) {
    await p.forget({ rpId: o.rpId, credentialId });
    return refuse('AUTHENTICATOR');
  }
  return { credentialId, prfSalt, prf };
}

/** 등록된 패스키로 PRF 값을 얻는다. */
export async function assertPasskey(
  p: PasskeyProvider,
  o: { rpId: string; credentialId: Uint8Array; prfSalt: Uint8Array },
): Promise<Uint8Array> {
  const { prf } = await p.get(o);
  if (!prf || prf.length !== 32)
    throw new PasskeyError(
      'NO_PRF',
      '이 기기에서는 패스키로 키를 열 수 없어요. 복구 문구를 써 주세요.',
    );
  return prf;
}
