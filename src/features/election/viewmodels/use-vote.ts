import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { env } from '@/common/lib';
import { downloadText } from '@/common/utils';
import {
  type BallotAudit,
  type Choice,
  type ElectionDetail,
  type ElectionStatus,
  type StoredReceipt,
  type VotingToken,
  TokenUnavailableError,
  auditPreparedBallot,
  issueVotingToken,
  prepareBallot,
  resolveBoxUrl,
  sealElection,
  submitBallot,
} from '@/features/election/models';

import { ballotDraft } from './ballot-draft';
import { box, elections, pins, voteStore } from './clients';
import { votingIsOver } from './election-view';

// 이 기기에 저장된 투표권·검증 코드가 바뀌면 화면을 다시 그리게 한다
const listeners = new Set<() => void>();
let version = 0;
const bump = () => {
  version++;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** 이 기기에 남아 있는 내 투표 상태 */
export function useLocalVote(id: string): {
  token: VotingToken | null;
  receipt: StoredReceipt | null;
} {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return { token: voteStore.getToken(id), receipt: voteStore.getReceipt(id) };
}

export const localReceiptOf = (id: string) => voteStore.getReceipt(id);
export const hasLocalToken = (id: string) => voteStore.getToken(id) !== null;

/** 받아 두고 아직 표를 내지 않은 투표권의 수. 로그아웃하기 전에 알려 준다. */
export const unspentTokenCount = () => voteStore.unspent().length;

/**
 * 로그아웃할 때 부른다. 이 사용자의 투표권과 검증 코드를 이 기기에서 지운다.
 * 아직 표를 내지 않은 투표권만 남긴다: 지우면 다시 받을 수 없어서 투표할 수 없게 된다.
 * 남긴 것도 다른 사용자로 로그인하면 읽지 않는다.
 */
export function clearLocalVotes() {
  voteStore.clear({ keepUnspent: true });
  bump();
}

/** 투표가 완전히 끝난 선거의 투표권은 더 쓸 데가 없다. 이 기기에서 지운다. 검증 코드는 남긴다. */
export function usePurgeEndedTokens(list: { id: string; status: ElectionStatus }[] | undefined) {
  useEffect(() => {
    if (!list) return;
    let changed = false;
    for (const e of list) {
      if (!votingIsOver(e.status)) continue;
      changed = voteStore.dropToken(e.id) || changed;
      voteStore.dropLegacyToken(e.id);
    }
    if (changed) bump();
  }, [list]);
}

export { TokenUnavailableError };

/** "투표하기": 투표권을 받는다(이미 있으면 그대로 쓴다). */
export function useIssueToken(detail: ElectionDetail | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!detail) throw new Error('선거 정보를 불러오지 못했어요.');
      // 표를 잠글 키가 믿을 만한지 먼저 본다. 아니면 투표권도 받지 않는다(한 번만 받을 수 있다).
      const seal = await sealElection(detail.election, detail.publicKey, pins);
      if (seal.problem)
        throw new Error(`${seal.problem} 투표를 시작하지 않았어요. 관리자에게 알려 주세요.`);
      return issueVotingToken({ election: detail.election, api: elections, store: voteStore });
    },
    onSettled: () => {
      bump();
      if (detail) void qc.invalidateQueries({ queryKey: ['election', detail.election.id] });
      void qc.invalidateQueries({ queryKey: ['elections'] });
    },
  });
}

/** 고른 내용으로 표를 만들어 메모리에 둔다. */
export function prepareDraft(detail: ElectionDetail, choices: Choice[]) {
  const token = voteStore.getToken(detail.election.id);
  if (!token) throw new TokenUnavailableError();
  const prepared = prepareBallot(detail.election, token, choices);
  ballotDraft.set(detail.election.id, { choices, prepared });
  return prepared;
}

/**
 * "표 열어 보기". 지금 표의 난수를 공개해 확인하고, 그 표는 버린 뒤 같은 선택으로 새 표를 만든다.
 */
export function useBallotAudit(detail: ElectionDetail | undefined) {
  const [audit, setAudit] = useState<BallotAudit | null>(null);
  const open = useCallback(() => {
    if (!detail) return;
    const id = detail.election.id;
    const { prepared } = ballotDraft.get(id);
    if (!prepared) return;
    const result = auditPreparedBallot(detail.election, prepared);
    // 열어 본 표는 여기서 버린다
    prepareDraft(detail, prepared.choices);
    setAudit(result);
  }, [detail]);
  const save = useCallback(() => {
    if (audit) downloadText('gpyo-audit.json', JSON.stringify(audit.record, null, 2));
  }, [audit]);
  return { audit, open, save, close: () => setAudit(null) };
}

/** 표를 투표함에 낸다. shownReceipt 는 확인 화면에 보여 준 검증 코드다: 바로 그 표만 낸다. */
export function useSubmitBallot(detail: ElectionDetail | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (shownReceipt: string) => {
      if (!detail) throw new Error('선거 정보를 불러오지 못했어요.');
      const id = detail.election.id;
      const token = voteStore.getToken(id);
      const { prepared } = ballotDraft.get(id);
      if (!token) throw new TokenUnavailableError();
      if (!prepared) throw new Error('고른 내용이 없어요. 다시 골라 주세요.');
      const receipt = await submitBallot({
        electionId: id,
        boxUrl: resolveBoxUrl(detail.boxUrl, env.boxBaseUrl),
        box,
        token,
        prepared,
        store: voteStore,
        allowRevote: detail.election.allowRevote,
        shownReceipt,
      });
      ballotDraft.clear(id);
      return receipt;
    },
    onSettled: () => {
      bump();
      void qc.invalidateQueries({ queryKey: ['turnout'] });
    },
  });
}
