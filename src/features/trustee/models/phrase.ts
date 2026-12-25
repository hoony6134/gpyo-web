import { randomBytes } from './bytes';
import { WORDLIST_KO } from './wordlist-ko';

/**
 * 복구 문구: 무작위 256비트를 낱말 24개로 적은 것.
 * 인코딩은 BIP-39 와 같다(256비트 + SHA-256 앞 8비트 = 264비트를 11비트씩 끊어 낱말 번호로).
 * 낱말만 빌려 쓴다. BIP-39 의 시드 만들기(PBKDF2)는 쓰지 않고, 256비트를 그대로 비밀로 쓴다.
 * 엔트로피가 꽉 차 있어서 암호 늘리기가 필요 없다.
 */
export const PHRASE_WORDS = 24;
export const PHRASE_BYTES = 32;

export class PhraseError extends Error {
  constructor(
    readonly reason: 'LENGTH' | 'UNKNOWN_WORD' | 'CHECKSUM',
    message: string,
    /** 목록에 없는 낱말의 자리(0부터) */
    readonly positions: number[] = [],
  ) {
    super(message);
    this.name = 'PhraseError';
  }
}

const index = new Map(WORDLIST_KO.map((w, i) => [w, i]));

async function checksum(entropy: Uint8Array): Promise<number> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    entropy as Uint8Array<ArrayBuffer>,
  );
  return new Uint8Array(digest)[0];
}

export const newPhraseEntropy = () => randomBytes(PHRASE_BYTES);

/** 256비트 → 낱말 24개 */
export async function encodePhrase(entropy: Uint8Array): Promise<string[]> {
  if (entropy.length !== PHRASE_BYTES) throw new Error('복구 문구의 비밀은 32바이트여야 해요.');
  const bits = [...entropy, await checksum(entropy)];
  const words: string[] = [];
  let acc = 0;
  let n = 0;
  for (const b of bits) {
    acc = (acc << 8) | b;
    n += 8;
    while (n >= 11) {
      n -= 11;
      words.push(WORDLIST_KO[(acc >> n) & 0x7ff]);
      acc &= (1 << n) - 1;
    }
  }
  return words;
}

/** 사용자가 친 글을 낱말로 나눈다: 공백·쉼표·줄바꿈·번호("1.")를 걷어 내고 NFC 로 맞춘다. */
export function splitPhrase(input: string): string[] {
  return input
    .normalize('NFC')
    .replace(/\d+\s*[.)]/g, ' ')
    .split(/[\s,·]+/u)
    .filter(Boolean);
}

/** 목록에 있는 낱말인가 */
export const isPhraseWord = (word: string) => index.has(word.normalize('NFC'));

/** 낱말 24개 → 256비트. 낱말 수, 모르는 낱말, 검사값을 차례로 확인한다. */
export async function decodePhrase(input: string | string[]): Promise<Uint8Array> {
  const words =
    typeof input === 'string' ? splitPhrase(input) : input.map((w) => w.normalize('NFC'));
  if (words.length !== PHRASE_WORDS)
    throw new PhraseError(
      'LENGTH',
      `복구 문구는 낱말 ${PHRASE_WORDS}개예요. 지금은 ${words.length}개예요.`,
    );
  const unknown = words.flatMap((w, i) => (index.has(w) ? [] : [i]));
  if (unknown.length)
    throw new PhraseError(
      'UNKNOWN_WORD',
      `${unknown.map((i) => i + 1).join(', ')}번째 낱말이 목록에 없어요. 적어 둔 것과 맞춰 봐 주세요.`,
      unknown,
    );
  const out = new Uint8Array(PHRASE_BYTES + 1);
  let acc = 0;
  let n = 0;
  let at = 0;
  for (const w of words) {
    acc = (acc << 11) | index.get(w)!;
    n += 11;
    while (n >= 8) {
      n -= 8;
      out[at++] = (acc >> n) & 0xff;
      acc &= (1 << n) - 1;
    }
  }
  const entropy = out.slice(0, PHRASE_BYTES);
  if ((await checksum(entropy)) !== out[PHRASE_BYTES])
    throw new PhraseError(
      'CHECKSUM',
      '복구 문구가 맞지 않아요. 낱말의 순서와 철자를 다시 확인해 주세요.',
    );
  return entropy;
}

/** 확인할 때 물어볼 자리 몇 개를 고른다(0부터, 오름차순). */
export function pickPhrasePositions(
  count = 4,
  random: (n: number) => Uint8Array = randomBytes,
): number[] {
  const picked = new Set<number>();
  while (picked.size < count) {
    const [b] = random(1);
    if (b < 240) picked.add(b % PHRASE_WORDS); // 240 = 24 × 10: 치우침 없이
  }
  return [...picked].sort((a, b) => a - b);
}
