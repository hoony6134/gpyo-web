import { formatNumber, formatPct, safeMaterials } from '@/common/utils';
import {
  type BallotType,
  type Decision,
  type ElectionDetail,
  type ElectionStatus,
  type Extension,
  type InvalidImpact,
  type KeyModeInfo,
  type Material,
  type Milestone,
  type MyBallotStatus,
  type ResultOutcome,
  type Turnout,
  type TurnoutMilestone,
  isRankedContest,
} from '@/features/election/models';

/** ended: 취소·미개표 종결·무효 처리로 끝난 선거. 결과 대신 공고가 나간다. */
export type Phase = 'upcoming' | 'open' | 'counting' | 'published' | 'ended';

export function phaseOf(status: ElectionStatus): Phase {
  switch (status) {
    case 'OPEN':
    case 'EXTENDED':
      return 'open';
    case 'PUBLISHED':
    case 'CONFIRMED':
      return 'published';
    case 'CLOSED_UNOPENED':
    case 'CANCELLED':
    case 'INVALIDATED':
      return 'ended';
    case 'DRAFT':
    case 'ROSTER_REVIEW':
    case 'FROZEN':
      return 'upcoming';
    default:
      return 'counting';
  }
}

/**
 * 더는 표를 낼 수 없는 상태인지. 마감 직후(CLOSED)와 기준 미달(EXTENSION_PENDING), 개표 보류는 투표 기간이
 * 연장될 수 있어서 넣지 않는다.
 */
export const votingIsOver = (status: ElectionStatus): boolean =>
  status === 'TALLIED' || phaseOf(status) === 'published' || phaseOf(status) === 'ended';

export type StatusBadge = {
  label: string;
  tone: 'accent' | 'positive' | 'warning' | 'neutral';
};

const badges: Record<ElectionStatus, StatusBadge> = {
  DRAFT: { label: '초안', tone: 'neutral' },
  ROSTER_REVIEW: { label: '명부 열람', tone: 'neutral' },
  FROZEN: { label: '예정', tone: 'neutral' },
  OPEN: { label: '진행 중', tone: 'accent' },
  EXTENDED: { label: '연장 투표 중', tone: 'accent' },
  CLOSED: { label: '마감', tone: 'neutral' },
  EXTENSION_PENDING: { label: '기준 미달', tone: 'warning' },
  TALLY_READY: { label: '개표 중', tone: 'neutral' },
  TALLY_HELD: { label: '개표 보류', tone: 'warning' },
  TALLIED: { label: '개표 완료', tone: 'neutral' },
  PUBLISHED: { label: '결과 공표', tone: 'positive' },
  CONFIRMED: { label: '확정', tone: 'positive' },
  CLOSED_UNOPENED: { label: '미개표 종결', tone: 'warning' },
  CANCELLED: { label: '취소', tone: 'neutral' },
  INVALIDATED: { label: '무효', tone: 'warning' },
};

export const statusBadge = (status: ElectionStatus): StatusBadge =>
  badges[status] ?? { label: status, tone: 'neutral' };

/** 개표 기준(%) — 꺼져 있으면 null */
export const quorumPctOf = (
  rules: { quorum?: { enabled?: boolean; turnoutPct?: number } } | undefined,
): number | null =>
  rules?.quorum?.enabled && typeof rules.quorum.turnoutPct === 'number'
    ? rules.quorum.turnoutPct
    : null;

export const isAbstain = (option: string) => option.trim() === '기권';

/**
 * 문항 k 의 선택지 o 에 붙은 참고 자료. 선택지 이름이 선거 정의와 같을 때만, 규칙에 맞는 링크만 돌려준다.
 */
export function materialsOf(
  detail: Pick<ElectionDetail, 'election' | 'contests'>,
  k: number,
  o: number,
): Material[] {
  const option = detail.contests?.[k]?.options?.[o];
  if (!option || option.label !== detail.election.contests[k]?.options[o]) return [];
  return safeMaterials(option.materials);
}

/** "비밀투표, 1명 선택". 문항 유형은 선거 정의와 서버가 준 문항 목록에서 읽는다. */
export function methodLabel(
  detail: Pick<ElectionDetail, 'election' | 'contests' | 'ballotType'>,
): string {
  const contests = detail.election.contests;
  const kind =
    contests.length > 1
      ? `${contests.length}개 문항`
      : isRankedContest(contests[0])
        ? '순위 선택'
        : detail.contests?.[0]?.type === 'YES_NO'
          ? '찬반'
          : '1명 선택';
  return `${isOpenBallot(detail) ? '기명투표' : '비밀투표'}, ${kind}`;
}

/** 기명투표인지. 서버가 알려 주지 않으면 비밀투표다. */
export const isOpenBallot = (e: { ballotType?: BallotType } | undefined) =>
  e?.ballotType === 'OPEN';

/** 기명투표에서 누가 무엇을 보는지. 투표하기 전, 고를 때, 제출하기 전에 같은 말로 알린다. */
export const OPEN_BALLOT_NOTICE =
  '기명투표예요. 내가 무엇을 골랐는지 이름과 함께 기록돼요. 기록은 개표가 끝난 뒤 선거 관리자만 볼 수 있고, 다른 유권자에게는 공개되지 않아요.';

/** 명부 없이 로그인한 모든 사용자가 참여하는 선거인지 */
export const isOpenElectorate = (e: { electorateMode?: string | null } | undefined | null) =>
  e?.electorateMode === 'OPEN';

/** 누가 로그인할 수 있는지. 명부 없는 선거에서 "로그인한 모든 사용자"가 누구인지 알릴 때 쓴다. */
export const LOGIN_GATE_NOTE = '학번이 인증된 학부생 계정만 로그인할 수 있어요.';

/** 투표율의 분모를 부르는 말 */
export const electorateWord = (e: { electorateMode?: string | null } | undefined | null) =>
  isOpenElectorate(e) ? '전체 학생' : '선거인';

/**
 * 무효 처리한 참여자의 표를 왜 빼지 않는지. 관리 화면과 결과 화면에서 같은 말로 알린다.
 * 비밀투표는 누구의 표인지 알 수 없어서, 기명투표는 누구를 빼느냐로 결과를 고를 수 없게 하려고 그대로 둔다.
 */
export const invalidBallotNote = (openBallot: boolean) =>
  openBallot
    ? '무효로 처리해도 이미 낸 표는 빼지 않아요. 누구를 빼느냐에 따라 결과가 달라지는 일을 막기 위해서예요. 그래서 득표는 그대로 두고, 그 표들이 결과를 바꿀 수 있는지를 따져서 알려요.'
    : '누가 어떤 표를 냈는지 알 수 없게 만든 투표라서 무효 처리한 사람의 표만 골라 뺄 수 없어요. 그래서 득표는 그대로 두고, 그 표들이 결과를 바꿀 수 있는지를 따져서 알려요.';

const people = (n: number) => `${n.toLocaleString('ko-KR')}명`;

/**
 * 무효 처리한 참여자의 표가 한 문항에 미치는 영향을 한 문장으로.
 * options 는 그 문항의 선택지 이름, invalid 는 무효 처리한 사람 수.
 */
export function impactText(c: InvalidImpact, invalid: number, options: string[]): string {
  if (invalid === 0) return '무효 처리한 참여자가 없어요.';
  const margin = `${c.margin.toLocaleString('ko-KR')}표`;
  if (c.holds === null)
    return c.atRisk
      ? `무효 처리한 ${people(invalid)}이 표 차이 ${margin}와 같거나 많아요. 순위 선택은 단계마다 표가 옮겨 가서 결과가 바뀔 수 있어요.`
      : `무효 처리한 ${people(invalid)}이 표 차이 ${margin}보다 적어요.`;
  if (c.holds)
    return `무효 처리한 ${people(invalid)}의 표가 모두 지금 결과를 만든 쪽에 들어 있었다고 가정하고 빼도 결과는 같아요.`;
  const worst = c.worstCase;
  const name = worst && worst.winner !== null ? (options[worst.winner] ?? '') : '';
  const becomes = !worst
    ? '결과가 달라져요'
    : worst.result === 'TIE'
      ? '동률이 돼요'
      : worst.result === 'ELECTED'
        ? `${name} 당선으로 바뀌어요`
        : worst.result === 'PASSED'
          ? '기준을 넘게 돼요'
          : worst.result === 'REJECTED'
            ? '기준에 못 미치게 돼요'
            : worst.result === 'NO_MAJORITY'
              ? '당선 기준을 넘는 후보가 없게 돼요'
              : '결과가 달라져요';
  return `무효 처리한 ${people(invalid)}의 표가 모두 지금 결과를 만든 쪽에 들어 있었다고 가정하고 빼면 ${becomes}.`;
}

/** 가장 최근 연장. 연장한 적이 없으면 null */
export const lastExtension = (e: { extensions?: Extension[] } | undefined): Extension | null =>
  e?.extensions?.length ? e.extensions[e.extensions.length - 1] : null;

/** 취소·종결·무효 처리 공고의 제목과 설명 */
export function endedNotice(status: ElectionStatus): { title: string; lead: string } | null {
  if (status === 'CLOSED_UNOPENED')
    return {
      title: '개표하지 않고 끝난 투표예요',
      lead: '표는 열지 않았어요. 투표율과 끝낸 이유만 공개돼요.',
    };
  if (status === 'CANCELLED')
    return { title: '취소된 투표예요', lead: '투표가 끝나기 전에 취소됐어요. 표는 열지 않아요.' };
  if (status === 'INVALIDATED')
    return {
      title: '무효 처리된 투표예요',
      lead: '개표한 결과를 무효로 했어요. 득표는 공개하지 않아요.',
    };
  return null;
}

/** 개표 기준에 못 미쳤는데도 표를 열기로 한 선거를 알리는 문장. 이유는 따로 붙인다 */
export function forcedTallyLine(status: ElectionStatus | string, quorumPct: number | null): string {
  const short = `투표율이 개표 기준${quorumPct === null ? '' : ` ${formatPct(quorumPct)}`}에 못 미쳤지만`;
  if (status === 'TALLIED' || status === 'PUBLISHED' || status === 'CONFIRMED')
    return `${short} 선거 관리자가 강제로 개표한 결과예요.`;
  if (endedNotice(status as ElectionStatus))
    return `${short} 선거 관리자가 강제로 개표하기로 했던 선거예요.`;
  return `${short} 선거 관리자가 강제로 개표하기로 했어요.`;
}

/** 기준까지 몇 명 남았는지. 인원수가 없으면(소규모 선거) null */
export function votersToQuorum(t: Turnout): number | null {
  if (t.quorumPct === null || t.quorumMet || t.electorate === undefined || t.voted === undefined)
    return null;
  // 명부 없는 선거는 무효 처리한 참여자를 뺀 수로 견준다
  return Math.max(0, Math.ceil((t.electorate * t.quorumPct) / 100) - (t.valid ?? t.voted));
}

export const MAX_MILESTONES = 5;
export const MILESTONE_LABEL_MAX = 20;

/** 설정에 적힌 마일스톤. 옛 서버나 잘못된 값이면 빈 목록 */
export function milestonesOf(rules: { milestones?: unknown } | undefined): Milestone[] {
  const raw = rules?.milestones;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is Milestone =>
        !!m && typeof m.percent === 'number' && m.percent > 0 && m.percent <= 100,
    )
    .map((m) => (typeof m.label === 'string' && m.label ? m : { percent: m.percent }))
    .sort((a, b) => a.percent - b.percent);
}

/**
 * 마일스톤마다 도달했는지와 도달까지 남은 사람 수. 서버(gpyo-api 의 status.ts)의 개표 기준과 같은 셈법이다:
 * 소수 첫째 자리까지의 퍼센트를 정수로 바꿔 견주고, "이상"이면 도달. 남은 수는 그 투표율이 되는 가장 적은 사람 수에서 뺀다.
 */
export function milestoneProgress(
  milestones: Milestone[],
  electorate: number,
  voted: number,
): TurnoutMilestone[] {
  return milestones.map((m) => {
    const tenths = Math.round(m.percent * 10);
    const needed = Math.ceil((tenths * electorate) / 1000);
    return {
      ...m,
      reached: electorate > 0 && voted * 1000 >= tenths * electorate,
      remaining: Math.max(0, needed - voted),
    };
  });
}

const milestonePct = (percent: number) =>
  `${Number.isInteger(percent) ? percent : percent.toFixed(1)}%`;

/** "마일스톤 50%" 또는 이름이 있으면 "목표 50%" */
export const milestoneName = (m: Milestone) =>
  `${m.label?.trim() || '마일스톤'} ${milestonePct(m.percent)}`;

/** 마일스톤의 지금 상태를 읽는 말: "마일스톤 50% 달성", "마일스톤 50%까지 37명 남았어요" */
export function milestoneText(m: TurnoutMilestone): string {
  const name = milestoneName(m);
  if (m.reached === null) return `${name}, 마감 뒤에 알 수 있어요`;
  if (m.reached) return `${name} 달성`;
  return m.remaining === undefined
    ? `${name}에 아직 못 미쳤어요`
    : `${name}까지 ${m.remaining.toLocaleString('ko-KR')}명 남았어요`;
}

const ruleLabels: Record<Decision['rule'], string> = {
  PLURALITY: '최다 득표',
  MAJORITY_VALID: '유효 투표의 과반',
  MAJORITY_CAST: '투표한 사람의 과반',
  MAJORITY_ELECTORATE: '전체 선거인의 과반',
  TWO_THIRDS_VALID: '유효 투표의 3분의 2 이상',
  RANKED: '마지막 단계에 남은 표의 과반',
};
export const winRuleLabel = (kind: Decision['rule']) => ruleLabels[kind] ?? kind;

export type DecisionView = {
  /** "김하늘 당선", "가결", "동률" 처럼 짧은 판정 */
  verdict: string;
  /** 판정을 풀어 쓴 한 문장 */
  detail: string;
  tone: 'positive' | 'warning' | 'neutral';
};

/**
 * 서버가 준 판정을 사람이 읽는 말로 옮긴다. 판정 자체는 서버(gpyo-api 의 outcome.ts)가 한다.
 * options 는 그 문항의 선택지 이름(선거 정의와 같은 순서).
 */
export function decisionView(d: Decision, options: string[]): DecisionView {
  const name = (i: number | null) => (i === null ? '' : (options[i] ?? `${i + 1}번`));
  const n = (v: number) => `${v.toLocaleString('ko-KR')}표`;
  const basis =
    d.needed === null
      ? `${winRuleLabel(d.rule)} 기준이에요.`
      : `${winRuleLabel(d.rule)}인 ${n(d.needed)}가 필요했어요.`;
  const candidate = d.subject === 'CANDIDATE';
  // 순위 선택의 동률은 득표가 같다는 뜻이 아니라, 가장 적은 표가 같아 탈락자를 정하지 못했다는 뜻이다
  if (d.rule === 'RANKED' && d.result === 'TIE')
    return {
      verdict: '동률',
      detail: `${d.leading.map(name).join(', ')} 가운데 누가 탈락할지 규칙만으로는 정하지 못했어요. 선거관리 기구가 탈락할 후보를 정해요.`,
      tone: 'warning',
    };
  switch (d.result) {
    case 'ELECTED':
      return {
        verdict: `${name(d.winner)} 당선`,
        detail: `${n(d.votes)}를 얻었어요. ${basis}`,
        tone: 'positive',
      };
    case 'PASSED':
      return {
        verdict: candidate ? '당선' : '가결',
        detail: `찬성이 ${n(d.votes)}예요. ${basis}`,
        tone: 'positive',
      };
    case 'REJECTED':
      return {
        verdict: candidate ? '낙선' : '부결',
        detail: `찬성이 ${n(d.votes)}예요. ${basis}`,
        tone: 'warning',
      };
    case 'TIE':
      return {
        verdict: '동률',
        detail: `${d.leading.map(name).join(', ')}이(가) ${n(d.votes)}로 같아요. 당선자는 선거관리위원회가 따로 정해요.`,
        tone: 'warning',
      };
    case 'NO_MAJORITY':
      return {
        verdict: '당선자 없음',
        detail: `가장 많이 얻은 ${d.leading.map(name).join(', ')}이(가) ${n(d.votes)}예요. ${basis}`,
        tone: 'warning',
      };
    default:
      return { verdict: '표 없음', detail: '셀 수 있는 표가 없어요.', tone: 'neutral' };
  }
}

/** 서버가 준 결과에서 문항별 판정을 꺼낸다. 옛 서버의 결과에는 없다. */
export function decisionsOf(outcome: unknown): Decision[] {
  const list = (outcome as ResultOutcome | null | undefined)?.decisions;
  return Array.isArray(list) ? list : [];
}

/** 공표된 결과의 한 줄 제목: 문항이 하나면 그 판정, 여럿이면 문항 수만 알린다. */
export function outcomeHeadline(
  outcome: unknown,
  contests?: { options: string[] }[],
): string | null {
  const decisions = decisionsOf(outcome);
  if (decisions.length === 1 && contests?.[0])
    return decisionView(decisions[0], contests[0].options).verdict;
  if (decisions.length > 1) return `${decisions.length}개 문항의 결과가 나왔어요`;
  return null;
}

/**
 * 공표된 결과에서 순위 선택 문항 k 의 동률을 푼 탈락 순서(선거관리 기구의 결정)를 꺼낸다.
 * 단계별 결과는 서버 값을 쓰지 않고 표 수에서 다시 계산하므로, 서버에서 받아 쓰는 것은 이 순서뿐이다.
 */
export function rankedOrderOf(outcome: unknown, k: number): number[] | null {
  const contests = (outcome as { contests?: unknown } | null)?.contests;
  if (!Array.isArray(contests)) return null;
  const order = (contests[k] as { ranked?: { order?: unknown } } | undefined)?.ranked?.order;
  return Array.isArray(order) && order.every((o) => Number.isInteger(o))
    ? (order as number[])
    : null;
}

// ── 개표 위원 키의 방식 ──

/**
 * 키 방식을 한 문장으로. 누가 보든 같은 문장이다.
 * 기명투표(개표 위원이 없다)이거나 옛 서버라 값이 없으면 null.
 */
export function keyModeLine(mode: KeyModeInfo | null | undefined): string | null {
  if (!mode || mode.trustees < 1) return null;
  const n = formatNumber(mode.trustees);
  if (mode.mode === 'THRESHOLD' && mode.threshold !== null)
    return mode.threshold >= mode.trustees
      ? `개표 위원 ${n}명이 모두 모여야 개표해요`
      : `개표 위원 ${n}명 중 ${formatNumber(mode.threshold)}명이 모이면 개표해요`;
  return `개표 위원 ${n}명이 모두 모여야 개표해요`;
}

/** 문턱 방식(실험 기능)인지 */
export const isThreshold = (mode: KeyModeInfo | null | undefined): boolean =>
  mode?.mode === 'THRESHOLD';

/** 16진 글자를 네 자씩 끊어 읽기 쉽게 한다 */
export const groupHex = (hex: string, size = 4): string =>
  (hex.match(new RegExp(`.{1,${size}}`, 'g')) ?? []).join(' ');

export type BallotStatusView = {
  tone: 'positive' | 'warning' | 'negative';
  /** 한 줄로 줄인 상태 */
  label: string;
  /** 풀어 쓴 설명 */
  text: string;
};

/** 게시판에서 직접 확인한 내 표의 상태를 사람이 읽는 말로 옮긴다. */
export function ballotStatusView(s: MyBallotStatus): BallotStatusView {
  const n = s.entries.toLocaleString('ko-KR');
  if (s.closingMatches === false)
    return {
      tone: 'negative',
      label: '게시판이 마감 공고와 달라요',
      text: `내려받은 게시판(기록 ${n}건)이 마감 공고와 달라요. 관리자에게 알려 주세요.`,
    };
  if (s.status === 'MISSING')
    return {
      tone: 'negative',
      label: '게시판에 없어요',
      text: `게시판 기록 ${n}건을 모두 검증했지만 이 검증 코드의 표가 없어요. 코드와 선거를 다시 확인하고, 맞다면 관리자에게 알려 주세요.`,
    };
  if (s.chainMatches === false)
    return {
      tone: 'negative',
      label: '기록이 바뀌었어요',
      text: '이 검증 코드의 표는 게시판에 있지만, 제출할 때 받아 둔 체인 값과 달라요. 게시판 기록이 바뀌었을 수 있어요. 관리자에게 알려 주세요.',
    };
  if (s.status === 'SUPERSEDED')
    return {
      tone: 'warning',
      label: '나중에 낸 표가 있어요',
      text: '이 검증 코드의 표는 게시판에 있지만, 같은 투표권으로 나중에 낸 표가 있어요. 집계에는 나중 표가 들어가요. 내가 다시 투표한 것이 아니라면 관리자에게 알려 주세요.',
    };
  return {
    tone: 'positive',
    label: s.tallied ? '집계에 들어갔어요' : '게시판에서 확인했어요',
    text: s.tallied
      ? `게시판 기록 ${n}건과 개표 기록을 검증했어요. 이 검증 코드의 표가 집계에 들어갔어요.`
      : `게시판 기록 ${n}건을 검증했어요. 이 검증 코드의 표가 ${(s.index + 1).toLocaleString('ko-KR')}번째 기록으로 들어 있고, 지금대로면 집계에 들어가요.`,
  };
}

/** 사람이 적거나 붙여 넣은 16진 값에서 띄어쓰기를 없애고 소문자로 맞춘다 */
export const normalizeHex = (text: string): string => text.replace(/[\s-]+/g, '').toLowerCase();

/** 게시판 끝 값(체인 해시)의 모양인지: 16진 64자 */
export const isHeadHex = (text: string): boolean => /^[0-9a-f]{64}$/.test(text);

/** 키 절차에 올라온 불만 한 건을 문장으로. who 는 위원 번호(0부터)를 부르는 이름으로 바꾼다 */
export function verdictLine(
  v: { by: number; against: number; atFault: number },
  who: (index: number) => string,
): string {
  const head = `${who(v.by)} 위원이 ${who(v.against)} 위원에게서 틀린 조각을 받았다고 알렸어요.`;
  return v.atFault === v.against
    ? `${head} 공개된 값으로 확인해 보니 조각이 정말 틀렸어요.`
    : `${head} 공개된 값으로 확인해 보니 조각은 맞았어요.`;
}
