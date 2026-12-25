import { electionKey, token as blindToken, trusteeKeygen } from 'gpyo-crypto';
import { describe, expect, it } from 'vitest';

import {
  generateTrusteeKey,
  keyFileName,
  parseKeyFile,
  parseSecretFile,
  secretFileName,
  secretFileOf,
} from './key-file';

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

describe('문턱 방식의 비밀 파일', () => {
  const secret = '5a'.repeat(32);

  it('전원 방식의 비밀키 파일과 format 이 달라 서로 읽히지 않는다', async () => {
    const file = await secretFileOf('e-th', 1, secret);
    expect(file.format).toBe('gpyo-trustee-secret/v1');
    expect(secretFileName(file)).toBe('gpyo-trustee-secret-e-th-1.json');
    const text = JSON.stringify(file);
    expect(await parseSecretFile(text, { electionId: 'e-th', index: 1 })).toEqual(file);

    // 문턱 방식의 비밀 파일을 전원 방식의 비밀키 파일로 읽지 않는다
    expect(() => parseKeyFile(text, { electionId: 'e-th', trustees: [] })).toThrow('문턱 방식');
    // 전원 방식의 비밀키 파일을 문턱 방식의 비밀 파일로 읽지 않는다
    const scalar = generateTrusteeKey('e-th', 1);
    await expect(
      parseSecretFile(JSON.stringify(scalar.file), { electionId: 'e-th', index: 1 }),
    ).rejects.toThrow('전원 방식');
    // format 만 바꿔 끼워도 읽히지 않는다(식별값이 없거나 맞지 않는다)
    await expect(
      parseSecretFile(
        JSON.stringify({ ...scalar.file, format: 'gpyo-trustee-secret/v1', secret: scalar.file.x }),
        { electionId: 'e-th', index: 1 },
      ),
    ).rejects.toThrow();
  });

  it('다른 선거, 다른 위원, 상한 파일은 받지 않는다', async () => {
    const file = await secretFileOf('e-th', 1, secret);
    const text = JSON.stringify(file);
    await expect(parseSecretFile(text, { electionId: 'other', index: 1 })).rejects.toThrow(
      '다른 선거',
    );
    await expect(parseSecretFile(text, { electionId: 'e-th', index: 0 })).rejects.toThrow(
      '2번 위원',
    );
    await expect(
      parseSecretFile(JSON.stringify({ ...file, secret: '5b'.repeat(32) }), {
        electionId: 'e-th',
        index: 1,
      }),
    ).rejects.toThrow('상했어요');
    await expect(parseSecretFile('not json', { electionId: 'e-th', index: 1 })).rejects.toThrow();
  });
});
