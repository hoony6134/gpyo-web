import { type BoardJson, type ElectionJson, type ShareJson } from 'gpyo-crypto';

// gpyo-docs/API.md 를 보고 손으로 쓴 타입. 백엔드가 OpenAPI 문서를 내면 생성 타입으로 바꾼다.

export type { BoardJson, ElectionJson, ShareJson };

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

/** 선거 설정에서 켜고 끄는 조건. gpyo-api 의 `Election.rules` JSON. */
export type ElectionRules = {
  quorum?: { enabled: boolean; turnoutPct: number };
  onShortfall?: string;
  extension?: { enabled: boolean; max: number };
  earlyCloseOnFullTurnout?: boolean;
  errorLimitPct?: number;
  revote?: boolean;
  abstain?: boolean;
  shuffleOptions?: boolean;
  objectionHours?: number;
  showQuorumProgress?: boolean;
};

/** GET /elections 의 한 항목 */
export type ElectionSummary = {
  id: string;
  title: string;
  status: ElectionStatus;
  opensAt: string;
  closesAt: string;
  eligible: boolean;
  tokenIssuedAt: string | null;
};

/** GET /elections/:id */
export type ElectionDetail = {
  election: ElectionJson;
  status: ElectionStatus;
  opensAt: string;
  closesAt: string;
  boxUrl: string;
  rules: ElectionRules;
  turnoutVisibility: TurnoutVisibility;
  me: { eligible: boolean; tokenIssuedAt: string | null };
  /** 규약에는 아직 없다. 서버가 주면 순위 투표 문항을 구분하는 데 쓴다. */
  contestTypes?: ContestType[];
};

/** GET /elections/:id/turnout. 선거인이 30명 미만이면 electorate, voted 가 빠진다. */
export type Turnout = {
  electorate?: number;
  voted?: number;
  pct: number;
  quorumPct: number | null;
  quorumMet: boolean;
  status: ElectionStatus;
  closesAt: string;
  updatedAt: string;
  /** 규약에는 아직 없다. 로그인 없이 보는 전체 공개 페이지에서 제목을 보여 주려면 필요하다. */
  title?: string;
  turnoutRefreshMin?: number;
};

/** GET /elections/:id/result */
export type ElectionResult = {
  counts: number[][];
  outcome: unknown;
  electorate: number;
  issued: number;
  ballots: number;
  boardHeadHash: string;
};

// ── gpyo-box ──
export type BoxElection = {
  election: ElectionJson;
  status: string;
  opensAt: string;
  closesAt: string;
  head: { count: number; chainHash: string };
};
export type BallotSubmission = { token: string; signature: string; ballot: string };
export type BallotAccepted = { receipt: string; revision: number; chainHash: string };
export type ReceiptLookup = { found: boolean; index?: number };

// ── 이 기기에만 두는 것 ──
export type VotingToken = { token: string; signature: string };
export type StoredReceipt = { receipt: string; revision: number; chainHash: string };
