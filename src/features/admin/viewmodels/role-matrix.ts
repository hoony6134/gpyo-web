/**
 * 역할마다 할 수 있는 일을 한 표로 보여 주려고 서버의 역할 정의(gpyo-api `src/rbac/permissions.ts`)를 옮긴 것.
 * 판정은 언제나 서버가 한다. 서버의 정의가 바뀌면 이 표도 같이 고쳐야 한다.
 */
export const MATRIX_ROLES = [
  { role: 'ORG_ADMIN', label: '단체 관리자' },
  { role: 'ELECTION_ADMIN', label: '선거 관리자' },
  { role: 'ROSTER_MANAGER', label: '명부 담당' },
  { role: 'ELIGIBILITY_REVIEWER', label: '자격 심사자' },
  { role: 'OBSERVER', label: '참관인' },
  { role: 'AUDITOR', label: '감사' },
] as const;

type MatrixRole = (typeof MATRIX_ROLES)[number]['role'];

const ROLE_PERMISSIONS: Record<MatrixRole, readonly string[]> = {
  ORG_ADMIN: [
    'election.create',
    'election.edit',
    'election.freeze',
    'election.close',
    'election.extend',
    'election.cancel',
    'electorate.view',
    'electorate.upload',
    'group.manage',
    'group.use',
    'eligibility.review',
    'tally.run',
    'result.publish',
    'electorate.participation',
    'result.view_ballots',
    'turnout.view_aggregate',
    'audit.view',
    'grant.manage',
  ],
  ELECTION_ADMIN: [
    'election.edit',
    'election.freeze',
    'election.close',
    'election.extend',
    'election.cancel',
    'group.use',
    'eligibility.review',
    'tally.run',
    'result.publish',
    'electorate.participation',
    'result.view_ballots',
    'turnout.view_aggregate',
    'audit.view',
  ],
  ROSTER_MANAGER: ['electorate.view', 'electorate.upload', 'group.manage', 'group.use'],
  ELIGIBILITY_REVIEWER: ['electorate.view', 'eligibility.review'],
  OBSERVER: ['turnout.view_aggregate', 'audit.view'],
  AUDITOR: ['turnout.view_aggregate', 'audit.view', 'electorate.view'],
};

const GROUPS: { title: string; rows: { permission: string; label: string }[] }[] = [
  {
    title: '선거',
    rows: [
      { permission: 'election.create', label: '선거 만들기' },
      { permission: 'election.edit', label: '초안 고치기' },
      { permission: 'election.freeze', label: '선거 확정하기' },
      { permission: 'election.close', label: '선거 마감하기' },
      { permission: 'election.extend', label: '투표 기간 연장하기' },
      {
        permission: 'election.cancel',
        label: '초안 파기, 선거 취소, 미개표 종결, 강제 개표, 무효 처리',
      },
    ],
  },
  {
    title: '명단과 선거인',
    rows: [
      { permission: 'electorate.upload', label: '명단 올리기' },
      { permission: 'group.manage', label: '명단 이름 바꾸기와 삭제' },
      { permission: 'group.use', label: '명단을 선거에 쓰기' },
      { permission: 'electorate.view', label: '명단과 선거인명부 보기' },
      { permission: 'eligibility.review', label: '이의신청 승인과 반려' },
      { permission: 'electorate.participation', label: '투표권을 받은 사람과 받지 않은 사람 보기' },
    ],
  },
  {
    title: '개표와 결과',
    rows: [
      { permission: 'tally.run', label: '개표 진행하기' },
      { permission: 'result.publish', label: '결과 공표하기' },
      { permission: 'result.view_ballots', label: '기명투표의 사람별 선택 보기' },
    ],
  },
  {
    title: '보기',
    rows: [
      { permission: 'turnout.view_aggregate', label: '투표율 보기' },
      { permission: 'audit.view', label: '맡은 범위의 감사 로그 보기' },
    ],
  },
  {
    title: '권한',
    rows: [{ permission: 'grant.manage', label: '권한 주고 회수하기' }],
  },
];

export type MatrixGroup = { title: string; rows: { label: string; allowed: boolean[] }[] };

/** 묶음별 줄과, 줄마다 역할 순서대로 할 수 있는지. */
export const roleMatrix: MatrixGroup[] = GROUPS.map((g) => ({
  title: g.title,
  rows: g.rows.map((r) => ({
    label: r.label,
    allowed: MATRIX_ROLES.map(({ role }) => ROLE_PERMISSIONS[role].includes(r.permission)),
  })),
}));
