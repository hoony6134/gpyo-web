// gpyo-docs/API.md 의 "관리" 표를 보고 손으로 쓴 타입.
// 응답 모양이 규약에 적혀 있지 않은 곳은 (추정) 이라고 적어 두었다.

export type TurnoutVisibility = 'NONE' | 'ELECTORATE' | 'PUBLIC';
export type ContestType = 'SINGLE' | 'YES_NO' | 'RANKED';

export type ElectionRulesInput = {
  quorum: { enabled: boolean; turnoutPct: number };
  onShortfall: 'COMMITTEE';
  extension: { enabled: boolean; max: number };
  earlyCloseOnFullTurnout: boolean;
  errorLimitPct: number | null;
  revote: boolean;
  abstain: boolean;
  shuffleOptions: boolean;
  objectionHours: number | null;
  showQuorumProgress: boolean;
};

/** POST /orgs/:org/elections */
export type CreateElectionInput = {
  title: string;
  opensAt: string;
  closesAt: string;
  contests: { title: string; type: ContestType; options: string[] }[];
  rules: ElectionRulesInput;
  groupVersionId: string;
  categoryFilter?: string;
  turnoutVisibility: TurnoutVisibility;
  /** 0 = 실시간, -1 = 마감 후에만 */
  turnoutRefreshMin: number;
  ballotType: 'SECRET' | 'OPEN';
};

export type CreatedElection = { id: string };

/** GET /elections/:id/admin (추정) */
export type TrusteeStatus = {
  index: number;
  userId: string;
  name?: string;
  keySubmitted: boolean;
  decryptionSubmitted: boolean;
};
export type AdminStatus = {
  issued: number;
  ballots: number;
  electorate?: number;
  trustees: TrusteeStatus[];
};

export type RosterRow = { studentId: string; name: string; email?: string; category?: string };

/** POST /groups/:id/versions */
export type VersionResult = {
  /** (추정) 선거를 만들 때 넣는 groupVersionId. 없으면 version 번호를 쓴다. */
  id?: string;
  version: number;
  memberCount: number;
  summary: string | null;
  contentHash: string;
  rejected: { row: number; reason: string }[];
};

export type Member = RosterRow & { source?: 'UPLOAD' | 'MANUAL' | 'APPROVAL' };
/** GET /groups/:id/versions/:v/members (추정) */
export type MembersPage = { members: Member[]; total: number; page: number; pageSize: number };

/** 규약에 명단 목록 조회가 없어, 이 기기에서 만든 명단만 기억해 둔다. */
export type KnownGroup = {
  id: string;
  orgId: string;
  name: string;
  versions: {
    id: string;
    version: number;
    memberCount: number;
    summary: string | null;
    contentHash: string;
  }[];
};
