import { electionKey, token as blindToken, trusteeKeygen } from 'gpyo-crypto';
import { describe, expect, it } from 'vitest';

import { generateTrusteeKey, keyFileName, parseKeyFile } from './key-file';

describe('개표 위원 키', () => {
  it('만든 공개키는 선거 공개키 검증을 통과하고, 제출할 값에는 비밀키가 없다', async () => {
    const id = 'e-trustee';
    const mine = generateTrusteeKey(id, 1);
    const other = trusteeKeygen(id, 0);
    const issuer = await blindToken.generateIssuerKey(2048);
    const election = {
      id,
      contests: [{ options: ['찬성', '반대'] }],
      issuerKey: { n: issuer.n.toString(16), e: issuer.e.toString(16) },
      trustees: [other.pub, mine.pub],
      allowRevote: false,
    };
    expect(() => electionKey(election)).not.toThrow();
    expect(JSON.stringify(mine.pub)).not.toContain(mine.file.x);
    expect(Object.keys(mine.pub).sort()).toEqual(['h', 'pok']);
    expect(keyFileName(mine.file)).toBe('gpyo-trustee-key-e-trustee-1.json');

    const text = JSON.stringify(mine.file);
    expect(parseKeyFile(text, { electionId: id, trustees: election.trustees })).toEqual(mine.file);
    expect(() =>
      parseKeyFile(text, { electionId: 'other', trustees: election.trustees }),
    ).toThrow();
    expect(() => parseKeyFile(text, { electionId: id, trustees: [mine.pub, other.pub] })).toThrow();
    expect(() => parseKeyFile('{"x":1}', { electionId: id, trustees: [] })).toThrow();
    expect(() => parseKeyFile('not json', { electionId: id, trustees: [] })).toThrow();
  });
});
