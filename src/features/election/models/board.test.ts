import {
  type EntryJson,
  boardHead,
  chainNext,
  genesisOf,
  issuerKey,
  newToken,
  receiptOf,
  token as blindToken,
  tokenMessage,
  trusteeKeygen,
} from 'gpyo-crypto';
import { beforeAll, describe, expect, it } from 'vitest';

import { bytesToHex } from '@/common/utils';

import { canonicalJson, decryptShare, electionMismatch, inspectBoard, runBoardJob } from './board';
import { type BoardJson, type ElectionJson } from './types';
import { prepareBallot } from './vote';

let issuer: blindToken.IssuerSecret;
let election: ElectionJson;
let secrets: string[];
let board: BoardJson;

/** 발급 키로 서명한 투표권으로 표 한 장을 만들어 게시판 끝에 붙인다 */
function cast(to: BoardJson, pick: number) {
  const token = newToken();
  const pk = issuerKey(to.election);
  const msg = tokenMessage(to.election.id, token);
  const { blinded, inv } = blindToken.blind(pk, msg);
  const signature = bytesToHex(
    blindToken.finalize(pk, msg, blindToken.blindSign(issuer, blinded), inv),
  );
  const { ballot } = prepareBallot(to.election, { token, signature }, [pick]);
  const receipt = receiptOf(ballot);
  const prev = to.entries.at(-1)?.chainHash ?? genesisOf(to.election);
  to.entries.push({
    token,
    signature,
    ballot,
    revision: 0,
    receipt,
    chainHash: chainNext(prev, token, 0, receipt),
  });
}

/** 투표함이 표 하나만 남기고 체인을 다시 계산한 게시판 */
function only(entry: EntryJson): BoardJson {
  const chainHash = chainNext(genesisOf(election), entry.token, 0, entry.receipt);
  return { ...board, entries: [{ ...entry, chainHash }], tally: null };
}

beforeAll(async () => {
  issuer = await blindToken.generateIssuerKey(2048);
  const id = 'e-board-1';
  const trustees = [0, 1, 2].map((i) => trusteeKeygen(id, i));
  secrets = trustees.map((t) => t.x);
  election = {
    id,
    title: '제16대 G하우스장 선거',
    contests: [{ title: '하우스장', options: ['김하늘', '박바다', '기권'] }],
    issuerKey: { n: issuer.n.toString(16), e: issuer.e.toString(16) },
    trustees: trustees.map((t) => t.pub),
    allowRevote: false,
  };
  board = { format: 'gpyo-board/v1', election, entries: [], tally: null };
  for (const pick of [0, 1, 0, 2, 1]) cast(board, pick);
});

describe('선거 정의 견주기', () => {
  it('키 순서가 달라도 같은 정의는 같다고 본다', () => {
    const shuffled = Object.fromEntries(Object.entries(election).reverse()) as ElectionJson;
    expect(canonicalJson(shuffled)).toBe(canonicalJson(election));
    expect(electionMismatch(election, shuffled)).toBeNull();
  });

  it('id 만 같고 발급 키, 위원 키, 문항, 다시 투표 허용이 다르면 다르다고 한다', () => {
    const other = trusteeKeygen(election.id, 0).pub;
    expect(
      electionMismatch(election, { ...election, issuerKey: { ...election.issuerKey, e: '3' } }),
    ).toContain('발급 키');
    expect(
      electionMismatch(election, {
        ...election,
        trustees: [other, ...election.trustees!.slice(1)],
      }),
    ).toContain('위원');
    expect(
      electionMismatch(election, {
        ...election,
        contests: [{ title: '하우스장', options: ['박바다', '김하늘', '기권'] }],
      }),
    ).toContain('문항');
    expect(electionMismatch(election, { ...election, allowRevote: true })).toContain('다시 투표');
    expect(electionMismatch(election, { ...election, id: 'e-other' })).not.toBeNull();
    expect(electionMismatch(election, undefined)).not.toBeNull();
  });
});

describe('개표 위원의 게시판 확인 (전원 방식)', () => {
  it('검증한 게시판의 기록 수, 집계될 표 수, 끝 값, 선거 공개키를 돌려준다', () => {
    const seen = inspectBoard(board, election);
    expect(seen).toMatchObject({ entries: 5, counted: 5, head: board.entries[4].chainHash });
    expect(seen.electionKey).toMatch(/^[0-9a-f]{64}$/);
  });

  it('내가 아는 선거와 다른 선거 정의를 실은 게시판은 받아들이지 않는다', () => {
    const forged = { ...board, election: { ...election, allowRevote: true } };
    expect(() => inspectBoard(forged, election)).toThrow('내가 아는 선거와 달라요');
    expect(() => decryptShare(forged, 0, secrets[0], boardHead(forged), election)).toThrow(
      '내가 아는 선거와 달라요',
    );
  });

  it('마감 공고 없이는 전원 방식에서도 복호화하지 않는다', () => {
    const job = { kind: 'decrypt', board, index: 0, x: secrets[0] } as unknown as Parameters<
      typeof runBoardJob
    >[0];
    expect(runBoardJob(job)).toEqual({
      kind: 'error',
      reason: '마감 공고(게시판 기록 수와 끝 값) 없이는 복호화하지 않아요.',
    });
    expect(() =>
      decryptShare(board, 0, secrets[0], { entries: 5, head: 'abcd' }, election),
    ).toThrow('마감 공고');
  });

  it('투표함이 표 한 장만 남긴 게시판을 주면 공고와 달라서 복호화하지 않는다', () => {
    const closing = boardHead(board);
    const single = only(board.entries[3]);
    // 줄인 게시판은 그 자체로는 검증을 통과한다. 막는 것은 공고와의 비교뿐이다.
    expect(inspectBoard(single, election)).toMatchObject({ entries: 1, counted: 1 });
    for (const [i, x] of secrets.entries()) {
      const out = runBoardJob({
        kind: 'decrypt',
        board: single,
        index: i,
        x,
        expected: closing,
        election,
      });
      expect(out.kind).toBe('error');
    }
    // 공고와 같은 게시판이면 계산한다
    const ok = runBoardJob({
      kind: 'decrypt',
      board,
      index: 0,
      x: secrets[0],
      expected: closing,
      election,
    });
    expect(ok.kind).toBe('decrypt');
  });
});
