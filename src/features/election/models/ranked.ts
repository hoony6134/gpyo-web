import {
  type ContestJson,
  type RankedOutcome,
  contestShape,
  rankedOutcome,
  rankedTuples,
} from 'gpyo-crypto';

// 순위 선택 문항. 표에 담기는 것은 "1순위, 2순위" 조합 하나이고, 개표로 공개되는 것은 조합별 표 수다.
// 탈락과 이양은 그 표 수만으로 누구나 다시 계산할 수 있다(gpyo-crypto 의 rankedOutcome).

/** 문항 하나의 선택. 단일 선택·찬반이면 선택지 번호, 순위 선택이면 순위대로 적은 후보 번호(빈 배열은 기권). */
export type Choice = number | number[];

export const isRankedContest = (contest: ContestJson | undefined): boolean =>
  contest?.type === 'ranked';

/** 순위 선택 문항에서 아무 순위도 적지 않는 표(기권)를 받는지 */
export const allowsBlank = (contest: ContestJson): boolean => contest.allowBlank === true;

/** 표의 칸 하나가 뜻하는 것: 단일 선택이면 선택지 하나, 순위 선택이면 순위 조합 */
export function cellRanking(contest: ContestJson, cell: number): number[] {
  if (!isRankedContest(contest)) return [cell];
  return rankedTuples(contest.options.length, contest.depth ?? 2, allowsBlank(contest))[cell] ?? [];
}

export type RankedRow = {
  option: number;
  label: string;
  votes: number;
  /** 바로 앞 단계에서 탈락한 후보에게서 넘어온 표 */
  gained: number;
  /** 그 단계 분모에 대한 비율(%) */
  share: number;
};

export type RankedRoundReport = {
  /** 1부터 */
  round: number;
  /** 그 단계까지 남아 있는 후보 (기호순) */
  rows: RankedRow[];
  /** 과반을 따지는 분모 */
  denominator: number;
  /** 과반이 되는 가장 적은 표 수 */
  needed: number;
  /** 그 단계까지 더 세지 않게 된 표(다음 순위가 없거나 탈락한 후보뿐인 표) */
  exhausted: number;
  newlyExhausted: number;
  /** 이 단계에서 탈락한 후보와, 그 표가 다음 단계에서 간 곳 */
  eliminated: {
    option: number;
    label: string;
    votes: number;
    /** 최저 득표가 같아 정한 방법. lookback: 앞 단계 득표, order: 선거관리 기구의 결정 */
    tie: 'lookback' | 'order' | null;
    transfers: { option: number; label: string; votes: number }[];
    exhausted: number;
  } | null;
};

export type RankedReport = {
  status: RankedOutcome['status'];
  winner: { option: number; label: string } | null;
  /** 규칙만으로 탈락자를 정하지 못한 최저 득표 후보 */
  tied: { option: number; label: string }[];
  total: number;
  /** 아무 순위도 적지 않은 표 */
  blank: number;
  valid: number;
  rounds: RankedRoundReport[];
  /** 공개된 원자료: 조합별 표 수 */
  tuples: { ranking: number[]; labels: string[]; count: number }[];
  denominator: 'continuing' | 'valid' | 'counted';
  tieBreak: 'lookback' | 'stop';
  /** 선거관리 기구가 정한 탈락 순서. 없으면 null */
  order: number[] | null;
};

const validOrder = (order: unknown, options: number): number[] | null =>
  Array.isArray(order) &&
  order.length > 0 &&
  order.every((o) => Number.isInteger(o) && o >= 0 && o < options)
    ? (order as number[])
    : null;

/**
 * 조합별 표 수에서 단계별 탈락·이양을 다시 계산해 화면에 보일 모양으로 만든다.
 * 서버가 계산해 준 결과는 쓰지 않는다. `order` 는 최저 득표 동률을 푼 선거관리 기구의 결정(공표된 값)이다.
 * 표 수가 문항과 맞지 않으면 null.
 */
export function rankedReport(
  contest: ContestJson,
  counts: number[],
  order?: unknown,
): RankedReport | null {
  let outcome: RankedOutcome;
  let tuples: number[][];
  const decided = validOrder(order, contest.options.length);
  try {
    tuples = contestShape(contest).tuples ?? [];
    outcome = rankedOutcome(contest, counts, decided ? { order: decided } : {});
  } catch {
    return null;
  }
  const name = (o: number) => ({ option: o, label: contest.options[o] ?? `${o + 1}` });
  const rounds = outcome.rounds.map((r, i): RankedRoundReport => {
    const prev = outcome.rounds[i - 1];
    const next = outcome.rounds[i + 1];
    const rows = r.tallies.flatMap((votes, o) =>
      votes === null
        ? []
        : [
            {
              ...name(o),
              votes,
              gained: prev ? votes - (prev.tallies[o] ?? 0) : 0,
              share: r.denominator > 0 ? (votes / r.denominator) * 100 : 0,
            },
          ],
    );
    return {
      round: i + 1,
      rows,
      denominator: r.denominator,
      needed: Math.floor(r.denominator / 2) + 1,
      exhausted: r.exhausted,
      newlyExhausted: r.exhausted - (prev?.exhausted ?? 0),
      eliminated:
        r.eliminated === null
          ? null
          : {
              ...name(r.eliminated),
              votes: r.tallies[r.eliminated] ?? 0,
              tie: r.tie ?? null,
              transfers: next
                ? next.tallies.flatMap((votes, o) => {
                    const moved = votes === null ? 0 : votes - (r.tallies[o] ?? 0);
                    return moved > 0 ? [{ ...name(o), votes: moved }] : [];
                  })
                : [],
              exhausted: next ? next.exhausted - r.exhausted : 0,
            },
    };
  });
  return {
    status: outcome.status,
    winner: outcome.winner === null ? null : name(outcome.winner),
    tied: outcome.tied.map(name),
    total: counts.reduce((a, b) => a + b, 0),
    blank: outcome.blank,
    valid: outcome.valid,
    rounds,
    tuples: tuples.map((ranking, i) => ({
      ranking,
      labels: ranking.map((o) => name(o).label),
      count: counts[i] ?? 0,
    })),
    denominator: contest.denominator ?? 'continuing',
    tieBreak: contest.tieBreak ?? 'lookback',
    order: decided,
  };
}
