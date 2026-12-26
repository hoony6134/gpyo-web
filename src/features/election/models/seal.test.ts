import { createHash } from 'node:crypto';

import { electionPublicKey, token as blindToken, trusteeKeygen } from 'gpyo-crypto';
import { beforeAll, describe, expect, it } from 'vitest';

import { canonicalJson, checkBoard } from './board';
import { createPinStore, electionFingerprint, sealElection } from './seal';
import { type BoardJson, type ElectionJson } from './types';
import { memoryStorage } from './vote-store';

let election: ElectionJson;

beforeAll(async () => {
  const issuer = await blindToken.generateIssuerKey(2048);
  const id = 'e-seal-1';
  election = {
    id,
    title: '제16대 G하우스장 선거',
    contests: [{ title: '하우스장', options: ['김하늘', '박바다', '기권'] }],
    issuerKey: { n: issuer.n.toString(16), e: issuer.e.toString(16) },
    trustees: [0, 1, 2].map((i) => trusteeKeygen(id, i).pub),
    allowRevote: false,
  };
});

/** 위원 키만 다른 사람의 것으로 바꾼 선거 정의 */
const withOtherTrustees = (): ElectionJson => ({
  ...election,
  trustees: [0, 1, 2].map((i) => trusteeKeygen(election.id, i).pub),
});

describe('선거 지문', () => {
  it('SHA-256("gpyo/election|" + 정본 표기) 이고, 키 순서와 상관없다', async () => {
    const want = createHash('sha256')
      .update(`gpyo/election|${canonicalJson(election)}`, 'utf8')
      .digest('hex');
    expect(await electionFingerprint(election)).toBe(want);
    const shuffled = Object.fromEntries(Object.entries(election).reverse()) as ElectionJson;
    expect(await electionFingerprint(shuffled)).toBe(want);
  });

  it('정본 표기는 키를 정렬하고 공백을 넣지 않는다', () => {
    expect(canonicalJson({ b: [1, { d: null, c: 'x' }], a: true, skip: undefined })).toBe(
      '{"a":true,"b":[1,{"c":"x","d":null}]}',
    );
  });

  it('위원 키, 발급 키, 문항 가운데 무엇이 바뀌어도 달라진다', async () => {
    const f = await electionFingerprint(election);
    expect(await electionFingerprint(withOtherTrustees())).not.toBe(f);
    expect(
      await electionFingerprint({ ...election, issuerKey: { ...election.issuerKey, e: '3' } }),
    ).not.toBe(f);
    expect(
      await electionFingerprint({
        ...election,
        contests: [{ title: '하우스장', options: ['박바다', '김하늘', '기권'] }],
      }),
    ).not.toBe(f);
  });
});

describe('투표 전에 선거 공개키와 선거 지문 확인하기', () => {
  it('화면에 보일 키는 서버가 준 글자가 아니라 암호화에 쓰는 정의에서 계산한 값이다', async () => {
    const seal = await sealElection(election, electionPublicKey(election));
    expect(seal).toEqual({
      key: electionPublicKey(election),
      fingerprint: await electionFingerprint(election),
      problem: null,
    });
  });

  it('서버가 위원 키만 바꾼 정의를 주고 공개키 칸에는 진짜 값을 적어 두면 멈춘다', async () => {
    const served = withOtherTrustees();
    const seal = await sealElection(served, electionPublicKey(election));
    expect(seal.key).toBe(electionPublicKey(served));
    expect(seal.problem).toContain('선거 공개키');
  });

  it('위원 키의 증명이 틀린 정의로는 멈춘다', async () => {
    const [first, ...rest] = election.trustees!;
    const broken = { ...election, trustees: [{ ...first, pok: rest[0].pok }, ...rest] };
    const seal = await sealElection(broken, null);
    expect(seal.key).toBeNull();
    expect(seal.problem).not.toBeNull();
  });

  it('이 기기가 전에 본 선거 지문과 다른 정의가 오면 멈춘다', async () => {
    const pins = createPinStore(memoryStorage());
    expect((await sealElection(election, null, pins)).problem).toBeNull();
    expect((await sealElection(election, null, pins)).problem).toBeNull();
    // 공개키 칸까지 맞춰서 바꿔 준 경우에도 지문이 달라 드러난다
    const served = withOtherTrustees();
    const seal = await sealElection(served, electionPublicKey(served), pins);
    expect(seal.problem).toContain('처음 본 것과 달라요');
    // 기억한 값은 바뀌지 않는다
    expect((await sealElection(election, null, pins)).problem).toBeNull();
  });
});

describe('게시판 검증과 선거 정의', () => {
  it('id 만 같고 위원 키가 다른 선거 정의를 실은 게시판은 내가 아는 정의를 주면 통과하지 못한다', () => {
    const board: BoardJson = {
      format: 'gpyo-board/v1',
      election: withOtherTrustees(),
      entries: [],
      tally: null,
    };
    // 선거 id 만 견주면 통과한다 (고치기 전의 동작)
    expect(checkBoard(board, { electionId: election.id })).toMatchObject({ ok: true });
    expect(checkBoard(board, { electionId: election.id, election })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('개표 위원의 키가 달라요'),
    });
    expect(checkBoard({ ...board, election }, { electionId: election.id, election })).toMatchObject(
      { ok: true },
    );
  });
});
