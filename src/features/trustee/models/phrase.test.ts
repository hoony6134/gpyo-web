import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  PHRASE_WORDS,
  PhraseError,
  decodePhrase,
  encodePhrase,
  isPhraseWord,
  newPhraseEntropy,
  pickPhrasePositions,
  splitPhrase,
} from './phrase';
import { WORDLIST_KO } from './wordlist-ko';

describe('복구 문구', () => {
  it('낱말 목록은 BIP-39 한국어 목록 그대로다(2048개, 겹치지 않음, 해시 고정)', () => {
    expect(WORDLIST_KO.length).toBe(2048);
    expect(new Set(WORDLIST_KO).size).toBe(2048);
    expect(WORDLIST_KO.every((w) => w === w.normalize('NFC') && /^[가-힣]{2,4}$/.test(w))).toBe(
      true,
    );
    expect(createHash('sha256').update(WORDLIST_KO.join('\n')).digest('hex')).toBe(
      'bdda237495b010e85f5ff409314291fdd9a2e46df45a9620ea5def3296507fc6',
    );
  });

  it('256비트를 낱말 24개로 적고 그대로 되읽는다', async () => {
    for (let i = 0; i < 20; i++) {
      const entropy = newPhraseEntropy();
      const words = await encodePhrase(entropy);
      expect(words.length).toBe(PHRASE_WORDS);
      expect(words.every(isPhraseWord)).toBe(true);
      expect(await decodePhrase(words)).toEqual(entropy);
      expect(await decodePhrase(words.join(' '))).toEqual(entropy);
    }
  });

  it('BIP-39 와 같은 인코딩이다: 0 으로 찬 256비트의 마지막 낱말은 검사값 0x66 의 낱말', async () => {
    const words = await encodePhrase(new Uint8Array(32));
    expect(words.slice(0, 23)).toEqual(Array(23).fill(WORDLIST_KO[0]));
    expect(words[23]).toBe(WORDLIST_KO[0x66]);
    // 0xff 로 찬 256비트: 앞 23개는 마지막 낱말, 끝 낱말은 111 + 검사값
    const ones = await encodePhrase(new Uint8Array(32).fill(0xff));
    const sum = createHash('sha256').update(new Uint8Array(32).fill(0xff)).digest()[0];
    expect(ones.slice(0, 23)).toEqual(Array(23).fill(WORDLIST_KO[2047]));
    expect(ones[23]).toBe(WORDLIST_KO[(0b111 << 8) | sum]);
  });

  it('순서가 바뀌거나 낱말이 틀리면 검사값에서 걸린다', async () => {
    // 무작위 값이면 256번에 한 번은 바꾼 문구도 검사값을 통과하므로, 정해 둔 값으로 본다
    const words = await encodePhrase(Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) % 256));
    const swapped = [...words];
    const j = swapped.findIndex((w, i) => i > 0 && w !== swapped[0]);
    [swapped[0], swapped[j]] = [swapped[j], swapped[0]];
    await expect(decodePhrase(swapped)).rejects.toMatchObject({ reason: 'CHECKSUM' });

    // 낱말 하나를 다른 낱말로 바꾸면 256가지 가운데 255가지가 걸린다. 걸리는 것을 하나 찾아 확인한다
    let caught = 0;
    for (let k = 1; k <= 8; k++) {
      const wrong = [...words];
      wrong[5] = WORDLIST_KO[(WORDLIST_KO.indexOf(words[5]) + k) % 2048];
      caught += await decodePhrase(wrong).then(
        () => 0,
        (e) => (e instanceof PhraseError && e.reason === 'CHECKSUM' ? 1 : 0),
      );
    }
    expect(caught).toBeGreaterThanOrEqual(7);
  });

  it('낱말 수가 다르거나 목록에 없는 낱말이면 어디가 틀렸는지 알려 준다', async () => {
    const words = await encodePhrase(newPhraseEntropy());
    await expect(decodePhrase(words.slice(0, 23))).rejects.toMatchObject({ reason: 'LENGTH' });
    await expect(decodePhrase('')).rejects.toMatchObject({ reason: 'LENGTH' });
    const typo = [...words];
    typo[2] = '지스트';
    typo[20] = 'abandon';
    await expect(decodePhrase(typo)).rejects.toMatchObject({
      reason: 'UNKNOWN_WORD',
      positions: [2, 20],
    });
  });

  it('붙여 넣은 글의 번호, 쉼표, 줄바꿈, 풀어쓴 한글(NFD)을 받아 준다', async () => {
    const entropy = newPhraseEntropy();
    const words = await encodePhrase(entropy);
    const messy = words.map((w, i) => `${i + 1}. ${w.normalize('NFD')}`).join(',\n  ');
    expect(splitPhrase(messy)).toEqual(words);
    expect(await decodePhrase(messy)).toEqual(entropy);
  });

  it('확인할 자리는 겹치지 않게 고른다', () => {
    for (let i = 0; i < 50; i++) {
      const p = pickPhrasePositions(4);
      expect(p.length).toBe(4);
      expect(new Set(p).size).toBe(4);
      expect(p.every((n) => n >= 0 && n < 24)).toBe(true);
      expect([...p].sort((a, b) => a - b)).toEqual(p);
    }
  });
});
