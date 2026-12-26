// gpyo-api 의 관리용 요청·응답을 손으로 옮긴 타입 (gpyo-docs/API.md, gpyo-api/src 의 DTO).
import { type Material } from '@/common/utils';
import {
  type BallotType,
  type ClosingNotice,
  type ElectionOrg,
  type ElectionVisibility,
  type ElectorateMode,
  type Extension,
  type ForcedTally,
  type KeyModeInfo,
  type WinRuleKind,
} from '@/features/election/models';

import { type ApprovalRules } from './lifecycle';

export type { BallotType, ElectionVisibility, ElectorateMode, Extension, Material, WinRuleKind };

/** 당선·가결 기준. subject 는 찬반 문항이 안건(가결·부결)인지 후보(당선·낙선)인지 */
export type WinRule = { kind: WinRuleKind; subject?: 'MOTION' | 'CANDIDATE' };

export type TurnoutVisibility = 'NONE' | 'ELECTORATE' | 'PUBLIC';
/** 서버가 받는 문항 유형 */
export type ContestType = 'SINGLE' | 'YES_NO' | 'RANKED';

/** 순위 선택 문항에서 과반을 따지는 분모 */
export type RankedDenominator = 'continuing' | 'valid' | 'counted';
/** 순위 선택 문항에서 최저 득표가 같을 때 */
export type RankedTieBreak = 'stop' | 'lookback';
/** 순위 선택 문항의 설정. 확정하면 선거 정의에 들어가 공개되고 바꿀 수 없다. */
export type RankedInput = {
  /** 아무 순위도 적지 않는 표(기권)를 받을지 */
  allowBlank: boolean;
  denominator: RankedDenominator;
  tieBreak: RankedTieBreak;
};

/** GET /orgs 의 한 항목. `verified` 는 시스템 관리자가 확인한 단체라는 표시다. */
export type Org = { id: string; slug: string; name: string; verified: boolean };

// ── 권한과 감사 로그 ──

export type GrantRole =
  | 'SYSTEM_ADMIN'
  | 'ORG_ADMIN'
  | 'ELECTION_ADMIN'
  | 'ROSTER_MANAGER'
  | 'ELIGIBILITY_REVIEWER'
  | 'TRUSTEE'
  | 'OBSERVER'
  | 'AUDITOR';

/** 권한이 걸리는 범위. 이 화면은 시스템과 단체만 다룬다. */
export type GrantScope =
  | { resourceType: 'SYSTEM'; resourceId: null }
  | { resourceType: 'ORGANIZATION'; resourceId: string };

/** GET /grants 의 한 항목: 권한 부여와 받은 사람 */
export type GrantItem = {
  id: string;
  userId: string;
  /** role 과 permission 중 하나만 있다 */
  role: GrantRole | null;
  permission: string | null;
  resourceType: string;
  resourceId: string | null;
  note?: string | null;
  expiresAt: string | null;
  /** 옛 서버는 주지 않는다 */
  user?: { name: string; studentId: string | null };
  /** 지금 회수할 수 없는 이유. 회수하면 관리할 사람이 아무도 남지 않는 권한이다. 옛 서버는 주지 않는다 */
  revokeBlockedBy?: 'LAST_ORG_ADMIN' | 'LAST_ELECTION_ADMIN' | null;
};

/** POST /grants */
export type CreateGrantInput = {
  userId: string;
  role: GrantRole;
  resourceType: GrantScope['resourceType'];
  resourceId?: string;
  expiresAt?: string;
};

/** GET /audit 의 한 줄. 행위자는 내부 사용자 id 로만 적힌다(이름·학번은 없다). */
export type AuditEntry = {
  seq: string;
  at: string;
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  detail: Record<string, unknown> | null;
  prevHash: string;
  hash: string;
};

/** `next` 는 다음 쪽을 읽을 때 넘길 값. 더 없으면 null */
export type AuditPage = { items: AuditEntry[]; next: string | null };

// ── 단체 수 한도 ──

export type QuotaRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** 단체 수 한도를 늘려 달라는 요청 */
export type QuotaRequest = {
  id: string;
  reason: string;
  requested: number;
  status: QuotaRequestStatus;
  /** 승인하면서 정한 한도 */
  granted: number | null;
  /** 처리한 사람이 남긴 말 */
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
};

/** GET /org-quota-requests/mine */
export type MyQuota = {
  quota: number;
  used: number;
  /** 시스템 관리자는 한도가 없다 */
  unlimited: boolean;
  /** 요청할 수 있는 가장 큰 한도 */
  max: number;
  /** 가장 최근에 낸 요청 */
  request: QuotaRequest | null;
};

/** GET /org-quota-requests 의 한 항목 (시스템 관리자) */
export type QuotaReviewItem = QuotaRequest & {
  user: { id: string; name: string; studentId: string | null; quota: number; used: number };
};

/** GET /audit/verify: 체인을 처음부터 다시 계산한 결과 */
export type AuditCheck = {
  ok: boolean;
  count: number;
  headHash: string;
  brokenAtSeq: string | null;
};

/** GET /users?studentId= 의 한 항목 */
export type UserRef = { id: string; name: string; email: string; studentId: string | null };

export type ElectionRulesInput = {
  quorum: { enabled: boolean; turnoutPct: number };
  allowEarlyClose: boolean;
  onShortfall: 'COMMITTEE';
  /** maxMinutes: 한 번에 늘릴 수 있는 시간(분). 보내지 않으면 처음 정한 투표 기간까지 */
  extension: { enabled: boolean; max: number; maxMinutes?: number };
  /** 참여 현황(누가 투표권을 받았는지) 보기를 허용할지와, 투표 중에도 볼 수 있게 할지 */
  voterList: { enabled: boolean; whileOpen: boolean };
  errorLimitPct: number | null;
  revote: boolean;
  abstain: boolean;
  shuffleOptions: boolean;
  objectionHours: number | null;
  showQuorumProgress: boolean;
  /** 투표율 마일스톤. 보여 주기만 하고 개표를 막지 않는다 */
  milestones: { percent: number; label?: string }[];
};

/** `detail.materials` 는 후보에 붙이는 참고 자료 링크다. 없으면 `detail` 을 보내지 않는다. */
export type OptionInput = { label: string; number?: number; detail?: { materials: Material[] } };

/** POST /orgs/:org/elections */
export type CreateElectionInput = {
  title: string;
  opensAt: string;
  closesAt: string;
  contests: {
    title: string;
    type: ContestType;
    options: OptionInput[];
    ranked?: RankedInput;
    winRule?: WinRule;
  }[];
  rules: ElectionRulesInput;
  /** 누가 투표할 수 있는지. 보내지 않으면 명부 방식이다 */
  electorateMode?: ElectorateMode;
  /** 명부 방식에서만 보낸다. 초안을 고칠 때 null 이면 지정을 푼다 */
  groupVersionId?: string | null;
  categoryFilter?: string | null;
  /** 명부 없는 선거: 투표율의 분모로 쓰는 전체 학생 수와 그 출처 */
  electorateTotal?: number | null;
  electorateNote?: string | null;
  turnoutVisibility: TurnoutVisibility;
  /** 0 = 실시간, -1 = 마감 후에만 */
  turnoutRefreshMin: number;
  /** 공개 범위. 보내지 않으면 PUBLIC(주소를 아는 누구나) */
  visibility?: ElectionVisibility;
  ballotType: BallotType;
  approvalRules: ApprovalRules;
  /** 개표 위원 키의 방식(비밀투표만). 보내지 않으면 전원 방식 */
  keyMode?: KeyMode;
  /** 문턱 방식에서 개표에 필요한 위원 수 (2 이상) */
  keyThreshold?: number;
};

/** ALL: 위원 전원이 모여야 개표한다. THRESHOLD: 정한 수의 위원이 모이면 개표한다(실험 기능) */
export type KeyMode = 'ALL' | 'THRESHOLD';

/** 문턱 방식의 키 절차가 어디까지 왔는지 (GET /elections/:id/admin 의 keygen) */
export type KeygenSummary = {
  /** 절차의 이름. 다시 시작할 때마다 바뀐다 */
  ceremony: string;
  stage: 'keys' | 'deals' | 'confirms' | 'complete' | 'aborted';
  /** 지금 단계에서 아직 올리지 않은 위원 번호 */
  waiting: number[];
  /** 올라온 불만과 그 판정. 하나라도 있으면 이 절차는 무효다 */
  verdicts: { by: number; against: number; atFault: number }[];
  submitted: { keys: boolean[]; deals: boolean[]; confirms: boolean[] };
  startedAt: string | null;
};

/** 선거를 만들거나 상태를 바꾸는 요청의 응답 */
export type ElectionRef = { id: string; status: string };
/** PUT /elections/:id/trustees: resubmit 은 번호가 바뀌어 공개키를 다시 내야 하는 위원의 사용자 id */
export type TrusteesResult = ElectionRef & { resubmit?: string[] };
/** DELETE /elections/:id: 초안과 함께 지운 것의 수 */
export type ElectionDeleted = { id: string; deleted: true; trustees: number; trusteeKeys: number };

/**
 * POST /elections/:id/tally 의 응답. 게시판 검증이 한 요청에 끝나지 않으면 `verifying` 이 온다(HTTP 202).
 * 같은 요청을 다시 보내면 이어서 한다.
 */
export type TallyProgress = ElectionRef & { verifying?: { verified: number; total: number } };

/** GET /elections/:id/tally: 개표했지만 아직 공표하지 않은 결과. 모양은 공표된 결과와 같다. */
export type TallyPreview = { counts: number[][]; outcome: unknown; ballots: number };

export type TrusteeStatus = {
  /** 위원 번호(0부터) */
  index: number;
  userId: string;
  name: string;
  /** 전원 방식: 공개키를 냈는지. 문턱 방식: 키 절차의 세 단계를 모두 마쳤는지 */
  keySubmitted: boolean;
  /** 투표함에 부분 복호화를 냈는지. 투표함에서 읽지 못하면 false */
  decryptionSubmitted: boolean;
};

/** GET /elections/:id/admin */
export type AdminStatus = {
  id: string;
  /** org.personal 이면 단체가 아니라서 단체의 명단이나 권한을 찾는 데 쓸 수 없다 */
  orgId: string;
  org?: ElectionOrg;
  title: string;
  status: string;
  opensAt: string;
  closesAt: string;
  contests: {
    title: string;
    type: string;
    winRule?: unknown;
    /** 순위 선택 문항의 설정. 다른 유형에는 없다 */
    ranked?: unknown;
    options: {
      label: string;
      number: number | null;
      detail: { materials?: unknown } | null;
    }[];
  }[];
  rules: {
    quorum?: { enabled?: boolean; turnoutPct?: number };
    allowEarlyClose?: boolean;
    errorLimitPct?: number | null;
    extension?: { enabled?: boolean; max?: number; maxMinutes?: number };
    voterList?: { enabled?: boolean; whileOpen?: boolean };
    revote?: boolean;
    abstain?: boolean;
    shuffleOptions?: boolean;
    objectionHours?: number | null;
    showQuorumProgress?: boolean;
    milestones?: unknown;
  };
  groupVersionId: string | null;
  categoryFilter: string | null;
  turnoutVisibility: TurnoutVisibility;
  turnoutRefreshMin: number;
  frozenAt: string | null;
  rosterHash: string | null;
  /** 선거인 수. 확정 전에는 null */
  electorate: number | null;
  /** 투표권 발급 수. 확정 전에는 null */
  issued: number | null;
  /** 투표함의 기록 수. 확정 전이거나 투표함에서 읽지 못하면 null */
  ballots: number | null;
  /** 투표함이 알려 준 상태. TALLIED 면 위원 전원이 복호화를 냈다는 뜻 */
  boxStatus: string | null;
  trustees: TrusteeStatus[];
  // 아래는 옛 서버가 주지 않는다
  /** 공개 범위. 없으면 PUBLIC */
  visibility?: ElectionVisibility;
  ballotType?: BallotType;
  electorateMode?: ElectorateMode;
  electorateTotal?: number | null;
  electorateNote?: string | null;
  /** 명부 없는 선거: 무효로 처리한 참여자 수와 그것을 뺀 유효 참여 수 */
  invalid?: number | null;
  valid?: number | null;
  approvalRules?: ApprovalRules;
  extensions?: Extension[];
  /** 취소·미개표 종결·무효 처리한 시각과 사유 */
  endedAt?: string | null;
  endedReason?: string | null;
  /** 개표 기준 충족을 확인해 복호화 제출을 연 시각 */
  tallyReleasedAt?: string | null;
  /** 개표 기준 미달인데 강제로 개표하기로 했으면 그 시각과 이유 */
  forcedTally?: ForcedTally | null;
  /** 확정 뒤 제외한 선거인 수 */
  /** 확정한 뒤 명부를 비운 상태. 명부가 다시 생길 때까지 투표가 열리지 않는다 */
  electorateEmpty?: boolean;
  excluded?: number | null;
  quorumPct?: number | null;
  /** 지금 투표율이 개표 기준을 넘었는지. 기준이 없거나 확정 전이면 null */
  quorumMet?: boolean | null;
  /** 개표 위원 키의 방식. 기명투표면 null */
  keyMode?: KeyModeInfo | null;
  /** 선거 공개키 (16진) */
  publicKey?: string | null;
  /** 문턱 방식의 키 절차. 전원 방식이거나 아직 시작할 수 없는 설정이면 null */
  keygen?: KeygenSummary | null;
  /** 개표에 필요한 부분 복호화 수 */
  decryptionsRequired?: number | null;
  closing?: ClosingNotice | null;
};

export type RosterRow = { studentId: string; name: string; email?: string; category?: string };

/** GET /orgs/:org/groups 의 한 항목 */
export type Group = { id: string; orgId: string; name: string; latestVersion: number | null };

/** GET /groups/:id/versions 의 한 항목 (최신이 먼저) */
export type GroupVersion = {
  /** 선거를 만들 때 넣는 groupVersionId */
  id: string;
  version: number;
  source: string;
  fileName: string | null;
  memberCount: number;
  contentHash: string;
  summary: string | null;
  createdAt: string;
  /** 분류별 인원. 분류가 없는 명단이면 비어 있다 */
  categories?: { category: string; count: number }[];
};

/** label 은 하우스 거주자 양식에서 그 칸이 있는 호실 (예: "A동 G315호") */
export type RejectedRow = { row: number; label?: string; reason: string; message: string };

/** 명단 양식. standard: 학번과 이름(메일·분류는 있으면). housing: 호실배정표 */
export type RosterTemplateId = 'standard' | 'housing';

/** POST /groups/:id/versions. `?dryRun=true` 면 저장하지 않고 version, versionId 가 null 이다. */
export type VersionResult = {
  version: number | null;
  versionId: string | null;
  memberCount: number;
  summary: string;
  /** emailCleared: 다른 것은 그대로인데 메일만 비게 된 사람 수 */
  changes: { added: number; removed: number; changed: number; emailCleared: number };
  contentHash: string;
  rejected: RejectedRow[];
  /** 이 명단을 읽은 양식 */
  template: RosterTemplateId;
  /** 머리글을 보고 알아낸 양식 */
  detected: RosterTemplateId | null;
  /** 읽은 호실 수 (하우스 거주자 양식) */
  rooms: number | null;
  /** 분류별 인원. 분류가 없으면 category 가 null */
  categories: { category: string | null; count: number }[];
};

/** DELETE /groups/:id. `?dryRun=true` 면 지우지 않고 deleted 가 false 다. */
export type GroupDeleteResult = {
  id: string;
  deleted: boolean;
  versions: number;
  /** 가장 최근 버전의 인원수 */
  memberCount: number;
  /** 지우는 명단 행 수 (모든 버전) */
  memberRows: number;
  /** 이 명단으로 치르고 끝난 선거 수. 그 기록은 남는다 */
  detachedElections: number;
  revokedGrants: number;
};

/** 409 ROSTER_IN_USE 의 elections 한 항목 */
export type BlockingElection = {
  id: string;
  title: string;
  status: string;
  reason: 'DRAFT' | 'IN_PROGRESS';
};

export type Member = {
  studentId: string;
  name: string;
  email: string | null;
  category: string | null;
};
/** GET /groups/:id/versions/:v/members */
export type MembersPage = { items: Member[]; total: number; page: number; pageSize: number };
