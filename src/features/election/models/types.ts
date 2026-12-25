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
  | 'CONFIRMED'
  | 'CLOSED_UNOPENED'
  | 'CANCELLED'
  | 'INVALIDATED';

/** SECRET: 비밀투표(투표함·암호화), OPEN: 기명투표(누가 무엇을 골랐는지 기록) */
export type BallotType = 'SECRET' | 'OPEN';

/**
 * 개표 위원 키의 방식. ALL: 위원 전원이 모여야 개표한다. THRESHOLD: 위원 가운데 threshold 명이 모이면 개표한다(실험 기능).
 * trustees 는 개표 위원 수다.
 */
export type KeyModeInfo = {
  mode: 'ALL' | 'THRESHOLD';
  threshold: number | null;
  trustees: number;
};

/** 마감 공고: 투표가 끝난 게시판의 기록 수와 마지막 체인 해시. 서버가 투표함에서 읽어 적어 둔 값이다. */
export type ClosingNotice = { entries: number; head: string; recordedAt: string };

/** GET /elections/:id/closing. 공개 범위가 PUBLIC 이면 로그인 없이 볼 수 있다. */
export type ClosingInfo = {
  id: string;
  status: ElectionStatus;
  visibility?: ElectionVisibility;
  keyMode: KeyModeInfo | null;
  publicKey: string | null;
  closing: ClosingNotice | null;
};

/** 개표 기준에 못 미쳤지만 표를 열기로 한 시각과 이유. 이유는 공고에 그대로 나온다 */
export type ForcedTally = { decidedAt: string; reason: string };

/** 투표 기간 연장 한 번 */
export type Extension = {
  round: number;
  previousClosesAt: string;
  closesAt: string;
  reason: string | null;
  decidedAt: string;
};

/**
 * 누가 투표할 수 있는지. ROSTER: 선거인 명부에 있는 사람, OPEN: 로그인한 모든 사용자(명부 없음).
 * 옛 서버는 주지 않는다. 없으면 ROSTER 다.
 */
export type ElectorateMode = 'ROSTER' | 'OPEN';

export type TurnoutVisibility = 'NONE' | 'ELECTORATE' | 'PUBLIC';

/**
 * 선거의 공개 범위. PUBLIC: 주소를 아는 누구나, MEMBERS: 로그인한 사용자,
 * ELECTORATE: 선거인·개표 위원·관리 권한이 있는 사람만(그 밖의 사람에게는 서버가 없는 선거처럼 404 로 답한다).
 * 옛 서버는 주지 않는다. 없으면 PUBLIC 이다.
 */
export type ElectionVisibility = 'PUBLIC' | 'MEMBERS' | 'ELECTORATE';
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
  extension?: { enabled: boolean; max: number; maxMinutes?: number };
  earlyCloseOnFullTurnout?: boolean;
  errorLimitPct?: number | null;
  revote?: boolean;
  abstain?: boolean;
  shuffleOptions?: boolean;
  objectionHours?: number | null;
  showQuorumProgress?: boolean;
  /** 참여 현황을 볼 수 있는지와, 투표 중에도 볼 수 있는지(없으면 볼 수 있다) */
  voterList?: { enabled?: boolean; whileOpen?: boolean };
  /** 투표율 마일스톤(낮은 것부터). 보여 주기만 하고 개표를 막지 않는다 */
  milestones?: Milestone[];
};

/** 투표율 마일스톤. percent 는 0 초과 100 이하, 소수 첫째 자리까지 */
export type Milestone = { percent: number; label?: string };
/** 투표율 응답의 마일스톤. 투표율을 아직 공개하지 않으면 reached 가 null 이고, 인원수를 감추면 remaining 이 빠진다 */
export type TurnoutMilestone = Milestone & { reached: boolean | null; remaining?: number };

/**
 * 선거를 연 단체. `verified` 는 시스템 관리자가 확인한 단체라는 표시다.
 * `personal` 이면 단체 없이 개인이 만든 투표이고, `name` 은 만든 사람의 이름이다.
 */
export type ElectionOrg = { name: string; verified: boolean; personal?: boolean };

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
  /** 옛 서버는 주지 않는다. 기명투표면 tokenIssuedAt 이 투표한 시각이다. */
  ballotType?: BallotType;
  electorateMode?: ElectorateMode;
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
  /** 공개 범위. 옛 서버는 주지 않는다 */
  visibility?: ElectionVisibility;
  /** 옛 서버는 주지 않는다. 없으면 비밀투표다. */
  ballotType?: BallotType;
  electorateMode?: ElectorateMode;
  /** 명부 없는 선거에서 투표율의 분모로 쓰는 전체 학생 수와 그 출처 */
  electorateTotal?: number | null;
  electorateNote?: string | null;
  /** 연장 이력. 연장한 적이 없으면 빈 배열 */
  extensions?: Extension[];
  /** 취소·미개표 종결·무효 처리한 시각과 사유 */
  endedAt?: string | null;
  endedReason?: string | null;
  /** 개표 기준 미달인데 강제로 개표했으면 그 사실. 옛 서버는 주지 않는다 */
  forcedTally?: ForcedTally | null;
  /** 개표 위원 키의 방식. 기명투표면 null. 옛 서버는 주지 않는다 */
  keyMode?: KeyModeInfo | null;
  /** 선거 공개키 (16진). 전원 방식은 확정한 뒤, 문턱 방식은 키 절차가 끝난 뒤에 정해진다 */
  publicKey?: string | null;
  /** 마감 공고. 투표가 끝나기 전이면 null */
  closing?: ClosingNotice | null;
  me: {
    eligible: boolean;
    tokenIssuedAt: string | null;
    /**
     * 내가 개표 위원이면 순번(0부터)과 공개키 제출 여부(문턱 방식에서는 키 절차의 첫 기록을 올렸는지).
     * escrowKeyId 는 문턱 방식에서 내가 등록한 비밀의 식별값이다.
     */
    trustee: { index: number; keySubmitted: boolean; escrowKeyId?: string } | null;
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
  /** 명부 없는 선거에서만 온다 */
  electorateMode?: ElectorateMode;
  electorateNote?: string | null;
  /** 무효로 처리한 참여자 수와 그것을 뺀 유효 참여 수. 투표율과 개표 기준은 유효 참여 수로 계산한다 */
  invalid?: number;
  valid?: number;
  /** 갱신 주기가 "마감 후에만"이면 마감 전에는 null */
  pct: number | null;
  quorumPct: number | null;
  /** 기준이 없거나 아직 값을 공개하지 않으면 null */
  quorumMet: boolean | null;
  status: ElectionStatus;
  /** 선거의 공개 범위와 투표율 페이지의 공개 범위. 옛 서버는 주지 않는다 */
  visibility?: ElectionVisibility;
  turnoutVisibility?: TurnoutVisibility;
  closesAt: string;
  /** 투표 기간을 연장한 횟수. 연장한 적이 없으면 빠진다 */
  extensions?: number;
  /** 투표율 마일스톤. 두지 않았으면 빠진다 */
  milestones?: TurnoutMilestone[];
  updatedAt: string | null;
  /** 규약에는 아직 없다. 로그인 없이 보는 전체 공개 페이지에서 제목을 보여 주려면 필요하다. */
  title?: string;
  turnoutRefreshMin?: number;
};

export type WinRuleKind =
  'PLURALITY' | 'MAJORITY_VALID' | 'MAJORITY_CAST' | 'MAJORITY_ELECTORATE' | 'TWO_THIRDS_VALID';

/** 문항 하나의 당선·가결 판정. 서버가 득표와 설정으로 계산해 준다. */
export type Decision = {
  /** RANKED 는 순위 선택 문항의 탈락·이양 규칙이다. 고르는 기준이 아니라 문항 유형에서 나온다 */
  rule: WinRuleKind | 'RANKED';
  /** 찬반 문항이 무엇을 묻는가: CANDIDATE 면 당선·낙선, MOTION 이면 가결·부결 */
  subject: 'MOTION' | 'CANDIDATE';
  result: 'ELECTED' | 'PASSED' | 'REJECTED' | 'TIE' | 'NO_MAJORITY' | 'NO_VOTES';
  winner: number | null;
  leading: number[];
  cast: number;
  valid: number;
  abstain: number;
  denominator: number | null;
  needed: number | null;
  votes: number;
};

export type ResultOutcome = {
  turnoutPct?: number;
  quorum?: { quorumPct: number | null; quorumMet: boolean | null };
  decisions?: Decision[];
};

/**
 * GET /elections/:id/result. 공표된 결과이거나 종결 공고다.
 * 미개표 종결이면 득표가 없고 투표율만, 취소·무효 처리면 사유만 온다.
 */
export type ElectionResult = {
  /** 옛 서버는 주지 않는다. 없으면 공표된 결과다. */
  status?: 'PUBLISHED' | 'TALLIED' | 'CLOSED_UNOPENED' | 'CANCELLED' | 'INVALIDATED';
  visibility?: ElectionVisibility;
  ballotType?: BallotType;
  /** [문항][칸] 득표. 칸은 단일 선택·찬반이면 선택지, 순위 선택이면 순위 조합이다. */
  counts: number[][] | null;
  outcome: ResultOutcome | null;
  electorate: number | null;
  issued: number | null;
  ballots: number | null;
  boardHeadHash: string | null;
  publishedAt?: string | null;
  extensions?: Extension[];
  endedAt?: string | null;
  endedReason?: string | null;
  /** 개표 기준 미달인데 강제로 개표했으면 그 사실. 옛 서버는 주지 않는다 */
  forcedTally?: ForcedTally | null;
};

/** 무효 처리한 참여자의 표가 한 문항의 결과에 미칠 수 있는 영향 */
export type InvalidImpact = {
  title: string;
  /** 1위와 2위의 표 차이 */
  margin: number;
  /** 무효 처리한 사람들의 표가 결과를 바꿀 수 있는 범위인지 */
  atRisk: boolean;
  /** 가장 불리하게 가정해도 결과가 같은지. 순위 선택처럼 계산하지 않는 문항은 null */
  holds: boolean | null;
  /** 무효 처리한 사람이 모두 결과와 반대로 투표했다고 가정했을 때의 판정 */
  worstCase: {
    result: Decision['result'];
    winner: number | null;
    votes: number;
    needed: number | null;
  } | null;
};

/** GET /elections/:id/participants/summary. 명부 없는 선거의 참여 수. 이름은 없다. */
export type ParticipantSummary = {
  electorateMode: 'OPEN';
  status: ElectionStatus;
  ballotType?: BallotType;
  /** 전체 학생 수와 그 출처 */
  total: number;
  note: string | null;
  participants: number;
  invalid: number;
  valid: number;
  pct: number;
  quorumPct: number | null;
  quorumMet: boolean | null;
  /** 개표 기준을 넘는 가장 적은 유효 참여 수 */
  quorumNeeded: number | null;
  rosterHash?: string | null;
  participantsHash?: string | null;
  /** 개표한 뒤에만 있다 */
  contests: InvalidImpact[] | null;
  atRisk: boolean | null;
};

/** 기명투표에서 내가 낸 표 */
export type MyOpenBallot = { choices: number[] | null; castAt: string | null };

// ── gpyo-box ──
export type BoxElection = {
  election: ElectionJson;
  status: string;
  opensAt: string;
  closesAt: string;
  head: { count: number; chainHash: string };
  /** 부분 복호화를 낸 위원 번호와 개표에 필요한 수. 문턱 방식이면 위원 수(trustees)도 온다 */
  decryptions: { submitted: number[]; required: number; trustees?: number; held?: boolean };
};
export type BallotSubmission = { token: string; signature: string; ballot: string };
export type BallotAccepted = { receipt: string; revision: number; chainHash: string };
export type ReceiptLookup = { found: boolean; index?: number };

// ── 이 기기에만 두는 것 ──
export type VotingToken = { token: string; signature: string };
export type StoredReceipt = { receipt: string; revision: number; chainHash: string };
