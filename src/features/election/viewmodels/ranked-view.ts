import { formatNumber, josa } from '@/common/utils';
import {
  type Choice,
  type ElectionJson,
  type RankedReport,
  type RankedRoundReport,
  cellRanking,
  isRankedContest,
  rankedReport,
} from '@/features/election/models';

// 순위 선택 결과를 사람이 읽는 문장으로 옮긴다.

const votes = (n: number) => `${formatNumber(n)}표`;

/** 순위 하나를 적는 말. [] → '기권', [0] → '1순위 김하늘', [0, 1] → '1순위 김하늘, 2순위 박바다' */
export function rankingLabel(labels: string[]): string {
  if (labels.length === 0) return '기권';
  return labels.map((label, i) => `${i + 1}순위 ${label}`).join(', ');
}

/** 문항 하나의 선택을 적는 말. 단일 선택이면 선택지 이름, 순위 선택이면 순위 */
export const choiceLabel = (options: string[], choice: Choice): string =>
  typeof choice === 'number'
    ? (options[choice] ?? '')
    : rankingLabel(choice.map((o) => options[o] ?? ''));

/** 결과 맨 위의 한 줄 */
export function rankedHeadline(report: RankedReport): string {
  if (report.status === 'elected' && report.winner) return `${report.winner.label} 당선`;
  if (report.status === 'tie') return '동률이라 선거관리 기구의 결정이 필요해요';
  return '과반을 얻은 후보가 없어요';
}

const denominatorNote: Record<RankedReport['denominator'], string> = {
  continuing: '그 단계에 남아 있는 표',
  valid: '유효표 전체',
  counted: '기권을 포함한 전체 표',
};

/** 과반을 어떤 표를 기준으로 따지는지 */
export const denominatorLabel = (report: RankedReport) => denominatorNote[report.denominator];

/** 한 단계에서 일어난 일을 차례대로 적은 문장들 */
export function roundSentences(report: RankedReport, round: RankedRoundReport): string[] {
  const out: string[] = [];
  const last = round.round === report.rounds.length;
  const majority = `과반인 ${votes(round.needed)}`;
  const top = [...round.rows].sort((a, b) => b.votes - a.votes)[0];

  if (round.round === 1) out.push('모든 표를 1순위 후보에게 한 표씩 셌어요.');

  if (last && report.status === 'elected' && report.winner && top) {
    out.push(
      `${josa(report.winner.label, '이', '가')} ${votes(round.denominator)} 가운데 ${votes(top.votes)}를 얻어 ${majority} 이상을 채웠어요.`,
    );
    return out;
  }
  if (round.eliminated) {
    const e = round.eliminated;
    out.push(
      `${majority} 이상을 얻은 후보가 없어서, 표가 가장 적은 ${josa(e.label, '이', '가')} 탈락했어요.`,
    );
    if (e.tie === 'lookback')
      out.push('가장 적은 표가 같아서, 앞 단계에서 표가 더 적었던 후보를 탈락시켰어요.');
    if (e.tie === 'order')
      out.push('가장 적은 표가 같아서, 선거관리 기구가 정한 순서대로 탈락시켰어요.');
    if (e.votes === 0) out.push('이 후보에게는 옮길 표가 없어요.');
    else {
      for (const t of e.transfers)
        out.push(
          `${e.label}의 표 가운데 ${votes(t.votes)}는 다음 순위로 적힌 ${t.label}에게 옮겨 갔어요.`,
        );
      if (e.exhausted > 0)
        out.push(
          `${votes(e.exhausted)}는 다음 순위가 비어 있거나 이미 탈락한 후보여서, 다음 단계부터 세지 않아요.`,
        );
    }
    return out;
  }
  if (report.status === 'tie')
    out.push(
      `${majority} 이상을 얻은 후보가 없는데, 표가 가장 적은 후보가 여럿이에요(${report.tied.map((t) => t.label).join(', ')}). 누가 탈락할지는 선거관리 기구가 정해요.`,
    );
  else out.push(`${majority} 이상을 얻은 후보가 없고, 더 탈락시킬 후보도 없어요.`);
  return out;
}

/** 게시판을 다시 집계한 값을 한 줄로. 순위 선택 문항은 조합이 많아 결과만 적는다. */
export function countsSummary(election: ElectionJson, counts: number[][]): string {
  return counts
    .map((row, k) => {
      const contest = election.contests[k];
      if (!contest || !isRankedContest(contest))
        return row.map((n, o) => `${contest?.options[o] ?? o + 1} ${n}`).join(' · ');
      const firsts = contest.options.map((label, o) => {
        const n = row.reduce(
          (sum, c, cell) => sum + (cellRanking(contest, cell)[0] === o ? c : 0),
          0,
        );
        return `${label} ${n}`;
      });
      return `1순위 기준 ${firsts.join(' · ')}`;
    })
    .join(' / ');
}

export { rankedReport };
