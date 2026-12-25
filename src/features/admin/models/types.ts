// gpyo-api 의 관리용 요청·응답을 손으로 옮긴 타입 (gpyo-docs/API.md, gpyo-api/src 의 DTO).
import { type Material } from '@/common/utils';

export type { Material };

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

/** GET /orgs 의 한 항목 */
export type Org = { id: string; slug: string; name: string };

/** GET /users?studentId= 의 한 항목 */
export type UserRef = { id: string; name: string; email: string; studentId: string | null };

export type ElectionRulesInput = {
  quorum: { enabled: boolean; turnoutPct: number };
  allowEarlyClose: boolean;
  onShortfall: 'COMMITTEE';
  extension: { enabled: boolean; max: number };
  errorLimitPct: number | null;
  revote: boolean;
  abstain: boolean;
  shuffleOptions: boolean;
  objectionHours: number | null;
  showQuorumProgress: boolean;
};

/** `detail.materials` 는 후보에 붙이는 참고 자료 링크다. 없으면 `detail` 을 보내지 않는다. */
export type OptionInput = { label: string; number?: number; detail?: { materials: Material[] } };

/** POST /orgs/:org/elections */
export type CreateElectionInput = {
  title: string;
  opensAt: string;
  closesAt: string;
  contests: { title: string; type: ContestType; options: OptionInput[]; ranked?: RankedInput }[];
  rules: ElectionRulesInput;
  groupVersionId: string;
  categoryFilter?: string;
  turnoutVisibility: TurnoutVisibility;
  /** 0 = 실시간, -1 = 마감 후에만 */
  turnoutRefreshMin: number;
  ballotType: 'SECRET';
};

/** 선거를 만들거나 상태를 바꾸는 요청의 응답 */
export type ElectionRef = { id: string; status: string };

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
  keySubmitted: boolean;
  /** 투표함에 부분 복호화를 냈는지. 투표함에서 읽지 못하면 false */
  decryptionSubmitted: boolean;
};

/** GET /elections/:id/admin */
export type AdminStatus = {
  id: string;
  orgId: string;
  title: string;
  status: string;
  opensAt: string;
  closesAt: string;
  contests: {
    title: string;
    type: string;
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
};

export type RejectedRow = { row: number; reason: string; message: string };

/** POST /groups/:id/versions. `?dryRun=true` 면 저장하지 않고 version, versionId 가 null 이다. */
export type VersionResult = {
  version: number | null;
  versionId: string | null;
  memberCount: number;
  summary: string;
  changes: { added: number; removed: number; changed: number };
  contentHash: string;
  rejected: RejectedRow[];
};

export type Member = {
  studentId: string;
  name: string;
  email: string | null;
  category: string | null;
};
/** GET /groups/:id/versions/:v/members */
export type MembersPage = { items: Member[]; total: number; page: number; pageSize: number };
