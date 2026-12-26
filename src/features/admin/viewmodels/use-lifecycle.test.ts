import { describe, expect, it } from 'vitest';

import {
  actionKindLabel,
  actionNote,
  actionTitle,
  changeSummary,
  electionCan,
  extensionWindow,
  lookupOf,
  markBlockedMessage,
  participationCsv,
  participationHeld,
  participationWords,
  titleMatches,
} from './use-lifecycle';

describe('이 선거에서 내가 할 수 있는 일', () => {
  it('심사 권한만 있으면 수동 승인과 명부만 보이고, 설정과 진행은 보이지 않는다', () => {
    const can = electionCan(['electorate.view', 'eligibility.review']);
    expect(can.review).toBe(true);
    expect(can.electorate).toBe(true);
    expect(can.actions).toBe(true);
    expect(can.monitor).toBe(false);
    expect(can.edit).toBe(false);
    expect(can.participation).toBe(false);
    expect(can.grants).toBe(false);
  });

  it('참여 현황은 그 권한이 있는 선거 관리자에게만 보인다', () => {
    expect(electionCan(['electorate.participation']).participation).toBe(true);
    // 참관인과 개표 위원에게는 없다
    expect(electionCan(['turnout.view_aggregate', 'audit.view']).participation).toBe(false);
    expect(electionCan([]).participation).toBe(false);
    expect(electionCan(undefined).actions).toBe(false);
  });

  it('선거를 고칠 수 있으면 명부도 볼 수 있다', () => {
    expect(electionCan(['election.edit']).electorate).toBe(true);
  });
});

describe('연장할 수 있는 범위', () => {
  const now = new Date('2027-01-14T10:00:00Z');
  const base = {
    status: 'OPEN',
    opensAt: '2027-01-14T00:00:00Z',
    closesAt: '2027-01-14T12:00:00Z',
    rules: { quorum: { enabled: true, turnoutPct: 50 }, extension: { enabled: true, max: 2 } },
    extensions: [],
    quorumMet: false,
  };
  const why = (over: object) => {
    const w = extensionWindow({ ...base, ...over }, now);
    return w.allowed ? null : w.why;
  };

  it('허용한 선거에서 개표 기준에 못 미쳤을 때만 연장할 수 있다', () => {
    expect(why({ rules: { quorum: base.rules.quorum } })).toContain('허용하지 않은');
    expect(why({ rules: { extension: base.rules.extension } })).toContain('개표 기준이 없는');
    expect(why({ quorumMet: true })).toContain('이미 개표 기준을 넘어서');
    expect(why({ status: 'FROZEN' })).toContain('투표 중이거나');
    expect(why({ status: 'TALLIED' })).toContain('투표 중이거나');
    expect(why({})).toBeNull();
    expect(why({ status: 'CLOSED' })).toBeNull();
    expect(
      why({ status: 'CLOSED', forcedTally: { decidedAt: '2027-01-14T13:00:00Z', reason: '사유' } }),
    ).toContain('강제로 개표하기로 한');
  });

  it('한 번에 처음 정한 투표 기간만큼까지, 지금의 종료 시각 뒤로 늘린다', () => {
    const w = extensionWindow(base, now);
    expect(w).toMatchObject({ allowed: true, left: 2 });
    if (!w.allowed) return;
    expect(w.min.toISOString()).toBe('2027-01-14T12:00:00.000Z');
    expect(w.max.toISOString()).toBe('2027-01-15T00:00:00.000Z');
  });

  it('마감한 뒤에는 지금부터 세고, 횟수를 다 쓰면 더 할 수 없다', () => {
    const late = extensionWindow({ ...base, status: 'CLOSED' }, new Date('2027-01-14T13:00:00Z'));
    expect(late.allowed && late.min.toISOString()).toBe('2027-01-14T13:00:00.000Z');
    const round = {
      round: 1,
      previousClosesAt: '2027-01-14T12:00:00Z',
      closesAt: '2027-01-14T14:00:00Z',
      reason: null,
      decidedAt: '2027-01-14T11:00:00Z',
    };
    const once = extensionWindow({ ...base, closesAt: round.closesAt, extensions: [round] }, now);
    // 연장한 뒤에도 한도는 처음 정한 12시간이다
    expect(once).toMatchObject({ allowed: true, left: 1 });
    expect(once.allowed && once.max.toISOString()).toBe('2027-01-15T02:00:00.000Z');
    expect(why({ extensions: [round, { ...round, round: 2 }] })).toContain('2번을 모두');
    expect(
      why({ rules: { ...base.rules, extension: { enabled: true } }, extensions: [round] }),
    ).toContain('1번을 모두');
  });

  it('설정한 분이 있으면 그만큼만 늘린다', () => {
    const w = extensionWindow(
      { ...base, rules: { ...base.rules, extension: { enabled: true, maxMinutes: 90 } } },
      now,
    );
    expect(w.allowed && w.max.toISOString()).toBe('2027-01-14T13:30:00.000Z');
  });
});

describe('승인하기 전에 알아야 할 것', () => {
  it('확정과 강제 개표의 요청에만, 기다리는 동안에만 붙는다', () => {
    expect(actionNote({ kind: 'FREEZE', status: 'PENDING' })).toContain('초안이 바뀌면');
    expect(actionNote({ kind: 'FORCE_TALLY', status: 'PENDING' })).toContain('기준에 못 미쳤');
    expect(actionNote({ kind: 'FORCE_TALLY', status: 'EXECUTED' })).toBeNull();
    expect(actionNote({ kind: 'CANCEL', status: 'PENDING' })).toBeNull();
  });
});

  it('켜지 않았고 투표 중일 때만 막는다: 값이 없는 선거도 서버처럼 막는다', () => {
  it('껐고 투표 중일 때만 막고, 값이 없는 옛 선거는 막지 않는다', () => {
    const rules = { voterList: { whileOpen: false } };
    expect(participationHeld({ status: 'OPEN', rules })).toBe(true);
    expect(participationHeld({ status: 'CLOSED', rules })).toBe(false);
    expect(participationHeld({ status: 'OPEN', rules: { voterList: {} } })).toBe(true);
    expect(participationHeld({ status: 'OPEN', rules: {} })).toBe(true);
  });
});

describe('권한을 줄 사람 찾기', () => {
  it('학번 8자리와 이메일을 가려낸다', () => {
    expect(lookupOf(' 20255001 ')).toEqual({ by: 'studentId', value: '20255001' });
    expect(lookupOf('kim@gm.gist.ac.kr')).toEqual({ by: 'email', value: 'kim@gm.gist.ac.kr' });
    expect(lookupOf('2025500')).toBeNull();
    expect(lookupOf('김지스트')).toBeNull();
    expect(lookupOf('')).toBeNull();
  });
});

describe('명부를 바꾸는 요청', () => {
  const none = { name: null, category: null, was: null, rosterLabel: null, categoryFilter: null };

  it('참여자 무효 처리는 사람 수만 적고, 요청 제목도 그에 맞춘다', () => {
    const mark = { ...none, studentId: null, op: 'MARK_INVALID' as const, count: 12 };
    expect(changeSummary(mark)).toBe(
      '참여자 12명을 무효로 처리해요. 유효 참여 수에서만 빠지고 표는 그대로 남아요.',
    );
    expect(changeSummary({ ...mark, op: 'MARK_VALID', count: 3 })).toBe(
      '참여자 3명의 무효 처리를 되돌려요.',
    );
    expect(actionTitle({ kind: 'ROSTER_CHANGE_AFTER_FREEZE', change: mark })).toBe(
      '참여자 무효 처리',
    );
    expect(
      actionTitle({ kind: 'ROSTER_CHANGE_AFTER_FREEZE', change: { ...mark, op: 'MARK_VALID' } }),
    ).toBe('참여자 무효 처리 되돌리기');
    expect(actionTitle({ kind: 'EXTEND', change: null })).toBe(actionKindLabel('EXTEND'));
    expect(markBlockedMessage('ALREADY_PUBLISHED')).toMatch(/공표/);
  });

  it('승인하는 사람이 읽을 한 문장으로 풀어 쓴다', () => {
    expect(changeSummary(null)).toBeNull();
    expect(changeSummary({ ...none, op: 'EXCLUDE', studentId: '20255002' })).toBe(
      '20255002 선거인을 제외해요.',
    );
    expect(
      changeSummary({ ...none, op: 'ADD', studentId: '20255009', name: '새사람', category: 'G' }),
    ).toBe('새사람 20255009 선거인을 추가해요. 분류는 G이에요.');
    expect(
      changeSummary({
        ...none,
        op: 'UPDATE',
        studentId: '20255001',
        name: '개명함',
        was: { name: '가나다', category: 'G' },
      }),
    ).toBe(
      '20255001 선거인의 이름을 가나다에서 개명함(으)로, 분류를 G에서 분류 없음(으)로 고쳐요.',
    );
    expect(changeSummary({ ...none, op: 'REMOVE', studentId: '20255002', name: '라마바' })).toBe(
      '라마바 20255002 선거인을 명부에서 지워요.',
    );
    expect(
      changeSummary({
        ...none,
        op: 'RETAKE',
        studentId: null,
        rosterLabel: 'G하우스 v3',
        categoryFilter: 'G',
      }),
    ).toBe('G하우스 v3에서 명부를 다시 가져와요. 분류가 G인 사람만 넣어요.');
    expect(changeSummary({ ...none, op: 'CLEAR', studentId: null })).toBe(
      '선거인 명부를 전부 비워요.',
    );
  });

  it('명부를 비우려면 선거 제목을 그대로 적어야 한다', () => {
    expect(titleMatches(' 제16대 G하우스장 선거 ', '제16대 G하우스장 선거')).toBe(true);
    expect(titleMatches('제16대 G하우스장', '제16대 G하우스장 선거')).toBe(false);
    expect(titleMatches('', '제16대 G하우스장 선거')).toBe(false);
  });
});

describe('참여 현황', () => {
  it('비밀투표에서는 투표했다고 말하지 않고 투표권을 받았다고 말한다', () => {
    const secret = participationWords('TOKEN_ISSUED');
    expect(secret.done).toBe('투표권을 받은 사람');
    expect(secret.pending).toBe('아직 받지 않은 사람');
    expect(secret.note).toContain('사람과 표를 이어 볼 수 없어서');
    const open = participationWords('BALLOT_CAST');
    expect(open.done).toBe('투표한 사람');
    expect(open.pending).toBe('아직 투표하지 않은 사람');
  });

  it('파일에는 학번, 이름, 분류, 참여 여부만 들어가고 수식으로 읽힐 값은 막는다', () => {
    const csv = participationCsv(
      [
        { studentId: '20255001', name: '가나다', category: 'G', done: true, excluded: false },
        {
          studentId: '20255002',
          name: '=HYPERLINK("x")',
          category: null,
          done: false,
          excluded: true,
        },
        { studentId: '20255003', name: '쉼표, 있음', category: null, done: false, excluded: false },
      ],
      'TOKEN_ISSUED',
    );
    expect(csv.split('\n')).toEqual([
      '학번,이름,분류,투표권,비고',
      '20255001,가나다,G,받음,',
      '20255002,"\'=HYPERLINK(""x"")",,아직,제외됨',
      '20255003,"쉼표, 있음",,아직,',
    ]);
    expect(participationCsv([], 'BALLOT_CAST')).toBe('학번,이름,분류,투표,비고');
  });
});
