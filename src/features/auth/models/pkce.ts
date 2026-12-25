const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export const randomString = (bytes = 32) =>
  b64url(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));

/** PKCE S256: code_challenge = BASE64URL(SHA-256(code_verifier)) */
export async function challengeOf(verifier: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  return b64url(new Uint8Array(digest));
}
