import { type BoardJson, type ElectionJson, type ShareJson } from 'gpyo-crypto';

import { type Material } from '@/common/utils';

// gpyo-api 와 gpyo-box 의 응답을 손으로 옮긴 타입 (gpyo-docs/API.md).

export type { BoardJson, ElectionJson, Material, ShareJson };

export type ElectionStatus =
  | 'DRAFT'
  | 'ROSTER_REVIEW'
  | 'FROZEN'
  | 'OPEN'
  | 'CLOSED'
  | 'EXTENSION_PENDING'
  | 'EXTENDED'
  | 'TALLY_READY'
  | 'TALLY_HELD'
  | 'TALLIED'
  | 'PUBLISHED'
  | 'CONFIRMED';

export type TurnoutVisibility = 'NONE' | 'ELECTORATE' | 'PUBLIC';
export type ContestType = 'SINGLE' | 'YES_NO' | 'RANKED';

/**
 * 선거 설정에서 켜고 끄는 조건. gpyo-api 의 `Election.rules` JSON.
 * 서버가 해석하는 것은 revote, quorum, allowEarlyClose 뿐이고 나머지는 그대로 보관·공개한다.
 */
export type ElectionRules = {
  quorum?: { enabled: boolean; turnoutPct: number; strict?: boolean };
  /** 관리자의 조기 종료 허용 */
  allowEarlyClose?: boolean;
  onShortfall?: string;
  extension?: { enabled: boolean; max: number };
  earlyCloseOnFullTurnout?: boolean;
  errorLimitPct?: number | null;
  revote?: boolean;
  abstain?: boolean;
  shuffleOptions?: boolean;
  objectionHours?: number | null;
  showQuorumProgress?: boolean;
};

/** 선거를 연 단체. `verified` 는 시스템 관리자가 확인한 단체라는 표시다. */
export type ElectionOrg = { name: string; verified: boolean };

/** GET /elections 의 한 항목 */
export type ElectionSummary = {
  id: string;
  title: string;
  /** 옛 서버는 주지 않는다 */
  org?: ElectionOrg;
  status: ElectionStatus;
  opensAt: string;
  closesAt: string;
  eligible: boolean;
  tokenIssuedAt: string | null;
  /** 내가 이 선거의 개표 위원인지 */
  trustee: boolean;
  /** 내가 이 선거의 진행 현황을 볼 수 있는지 */
  canManage: boolean;
};

/** GET /elections/:id. 선거인·개표 위원·관리자만 받는다. */
export type ElectionInfo = {
  id: string;
  title: string;
  /** 옛 서버는 주지 않는다 */
  org?: ElectionOrg;
  /** 확정 전(초안)에는 null */
  election: ElectionJson | null;
  status: ElectionStatus;
  opensAt: string;
  closesAt: string;
  /** 투표함의 출처. 경로 접두 /v1 은 붙어 있지 않다. */
  boxUrl: string;
  rules: ElectionRules;
  turnoutVisibility: TurnoutVisibility;
  turnoutRefreshMin: number;
  me: {
    eligible: boolean;
    tokenIssuedAt: string | null;
    /** 내가 개표 위원이면 순번(0부터)과 공개키 제출 여부 */
    trustee: { index: number; keySubmitted: boolean } | null;
    permissions: string[];
  };
  /**
   * 문항과 선택지, 선택지별 참고 자료. 순서는 `election.contests[].options` 와 같다.
   * 참고 자료는 여기에만 있고 선거 정의(ElectionJson)에는 들어 있지 않다. 옛 서버는 주지 않는다.
   */
  contests?: {
    title: string;
    type: string;
    /** 순위 선택 문항의 설정. 같은 값이 선거 정의(`election.contests[]`)에도 들어 있다. */
    ranked?: unknown;
    options: { label: string; number: number | null; materials?: Material[] }[];
  }[];
};

/** 확정된 선거. 유권자 화면은 이 모양만 다룬다. */
export type ElectionDetail = ElectionInfo & { election: ElectionJson };

/** GET /elections/:id/turnout. 선거인이 30명 미만이면 electorate, voted 가 빠진다. */
export type Turnout = {
  electorate?: number;
  voted?: number;
  /** 갱신 주기가 "마감 후에만"이면 마감 전에는 null */
  pct: number | null;
  quorumPct: number | null;
  /** 기준이 없거나 아직 값을 공개하지 않으면 null */
  quorumMet: boolean | null;
  status: ElectionStatus;
  closesAt: string;
  updatedAt: string | null;
  /** 규약에는 아직 없다. 로그인 없이 보는 전체 공개 페이지에서 제목을 보여 주려면 필요하다. */
  title?: string;
  turnoutRefreshMin?: number;
};

/** GET /elections/:id/result */
export type ElectionResult = {
  /** [문항][칸] 득표. 칸은 단일 선택·찬반이면 선택지, 순위 선택이면 순위 조합이다. */
  counts: number[][];
  outcome: unknown;
  electorate: number;
  issued: number;
  ballots: number;
  boardHeadHash: string;
  publishedAt?: string | null;
};

// ── gpyo-box ──
export type BoxElection = {
  election: ElectionJson;
  status: string;
  opensAt: string;
  closesAt: string;
  head: { count: number; chainHash: string };
  /** 부분 복호화를 낸 위원 번호와 필요한 수 */
  decryptions: { submitted: number[]; required: number };
};
export type BallotSubmission = { token: string; signature: string; ballot: string };
export type BallotAccepted = { receipt: string; revision: number; chainHash: string };
export type ReceiptLookup = { found: boolean; index?: number };

// ── 이 기기에만 두는 것 ──
export type VotingToken = { token: string; signature: string };
export type StoredReceipt = { receipt: string; revision: number; chainHash: string };
