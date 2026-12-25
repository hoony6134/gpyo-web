import {
  type ComplaintRecord,
  type ComplaintVerdict,
  type DkgStage,
  type ElectionJson,
  type KeygenJson,
  dkgNewSecret,
  dkgRound1,
  dkgStatus,
  dkgStep,
  electionPublicKey,
} from 'gpyo-crypto';

/**
 * 문턱 방식(t-of-n)의 키 절차를 위원의 기기에서 읽는 법 (gpyo-crypto PROTOCOL.md 9절).
 *
 * 서버는 기록을 전달만 한다. 여기서는 서버가 알려 준 진행 상태를 믿지 않고, 받은 기록에서 다시 계산한다:
 * 단계와 기다리는 위원은 dkgStatus 로, 내가 올릴 것은 dkgStep 으로, 선거 공개키는 electionPublicKey 로.
 * 화면과 떨어뜨려 두어 가짜 기록으로 시험할 수 있다.
 */
export type { ComplaintVerdict, KeygenJson };

/** 화면에 보여 주는 세 단계 */
export type CeremonyStepId = 'key' | 'deal' | 'confirm';
export const CEREMONY_STEPS: { id: CeremonyStepId; label: string; detail: string }[] = [
  { id: 'key', label: '키 내기', detail: '위원마다 이번 절차에서 쓸 통신 키를 올려요.' },
  {
    id: 'deal',
    label: '조각 나누기',
    detail: '위원마다 비밀을 조각내어 다른 위원에게 잠가서 보내요.',
  },
  { id: 'confirm', label: '확인', detail: '받은 조각이 맞는지 확인하고 서명해요.' },
];

const STEP_OF: Record<Exclude<DkgStage, 'complete' | 'aborted'>, CeremonyStepId> = {
  keys: 'key',
  deals: 'deal',
  confirms: 'confirm',
};

/** 위원이 올릴 기록 하나. 서버의 POST /elections/:id/keygen 본문이 된다 */
export type CeremonyPost =
  | { kind: 'key' | 'deal' | 'confirm'; record: unknown }
  | { kind: 'complaint'; record: ComplaintRecord };

/** 비밀 없이도 알 수 있는 것: 절차가 어디까지 왔고 누구를 기다리는지 */
export type CeremonyProgress =
  | { kind: 'none' }
  | { kind: 'broken'; message: string }
  | {
      kind: 'running';
      step: CeremonyStepId;
      waiting: number[];
      done: Record<CeremonyStepId, boolean[]>;
    }
  | { kind: 'complete'; publicKey: string; done: Record<CeremonyStepId, boolean[]> }
  | { kind: 'aborted'; verdicts: ComplaintVerdict[] };

const filled = (k: KeygenJson): Record<CeremonyStepId, boolean[]> => ({
  key: k.keys.map((r) => r !== null),
  deal: k.deals.map((r) => r !== null),
  confirm: k.confirms.map((r) => r !== null),
});

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 끝난 절차의 선거 공개키 (16진 64자). 위원들이 서로 견주는 값이다. */
export const ceremonyPublicKey = (electionId: string, keygen: KeygenJson): string =>
  electionPublicKey({ id: electionId, keygen } as ElectionJson);

export function ceremonyProgress(electionId: string, keygen: KeygenJson | null): CeremonyProgress {
  if (!keygen) return { kind: 'none' };
  try {
    const st = dkgStatus(electionId, keygen);
    if (st.stage === 'aborted') return { kind: 'aborted', verdicts: st.verdicts };
    if (st.stage === 'complete')
      return {
        kind: 'complete',
        publicKey: ceremonyPublicKey(electionId, keygen),
        done: filled(keygen),
      };
    return { kind: 'running', step: STEP_OF[st.stage], waiting: st.waiting, done: filled(keygen) };
  } catch (e) {
    // 서버가 준 기록이 스스로 맞지 않는다. 이런 기록으로는 아무것도 올리지 않는다.
    return {
      kind: 'broken',
      message: `서버가 준 키 절차의 기록이 올바르지 않아요. 아무것도 올리지 않았어요. 관리자에게 알려 주세요. (${reason(e)})`,
    };
  }
}

/** 내 비밀로 본 지금 할 일 */
export type CeremonyTurn =
  /** 내가 올릴 기록이 있다 */
  | { kind: 'post'; step: CeremonyStepId; posts: CeremonyPost[] }
  /** 받은 조각이 틀려서 불만을 올려야 한다. 올리면 이 절차는 무효가 된다 */
  | { kind: 'complain'; against: number[]; posts: CeremonyPost[] }
  /** 내 차례는 끝났고 다른 위원을 기다린다 */
  | { kind: 'wait'; step: CeremonyStepId; waiting: number[] }
  /** 절차가 끝났고, 내 키와 확인이 기록에 들어 있으며, 내 몫도 맞다 */
  | { kind: 'done'; publicKey: string }
  | { kind: 'aborted'; verdicts: ComplaintVerdict[] }
  /** 내 자리에 내 비밀로 만든 것이 아닌 기록이 있거나, 기록이 올바르지 않다 */
  | { kind: 'blocked'; message: string };

/**
 * dkgStep 의 결과를 화면이 쓰는 모양으로 옮긴다. 같은 기록과 같은 비밀이면 언제나 같은 결과라서 화면을 열 때마다 불러도 된다.
 */
export function ceremonyTurn(
  electionId: string,
  keygen: KeygenJson,
  index: number,
  secret: string,
): CeremonyTurn {
  try {
    const step = dkgStep(electionId, keygen, index, secret);
    switch (step.action) {
      case 'key':
      case 'deal':
      case 'confirm':
        return {
          kind: 'post',
          step: step.action,
          posts: [{ kind: step.action, record: step.record }],
        };
      case 'complaints':
        return {
          kind: 'complain',
          against: step.records.map((r) => r.against),
          posts: step.records.map((record) => ({ kind: 'complaint', record })),
        };
      case 'wait':
        return step.stage === 'complete' || step.stage === 'aborted'
          ? { kind: 'blocked', message: '키 절차의 상태를 읽지 못했어요. 새로 고쳐 주세요.' }
          : { kind: 'wait', step: STEP_OF[step.stage], waiting: step.waiting };
      case 'done':
        return { kind: 'done', publicKey: ceremonyPublicKey(electionId, keygen) };
      case 'aborted':
        return { kind: 'aborted', verdicts: step.verdicts };
    }
  } catch (e) {
    return { kind: 'blocked', message: blockedMessage(index, reason(e)) };
  }
}

/** dkgStep 이 멈춘 까닭을 위원이 읽을 말로 옮긴다. 라이브러리의 설명은 그대로 덧붙인다. */
function blockedMessage(index: number, why: string): string {
  if (why.includes('이 비밀로 만든 것이 아닙니다'))
    return `${index + 1}번 위원 자리에 내 비밀로 만들지 않은 기록이 올라와 있어요. 다른 기기에서 다른 비밀로 진행했다면 그 비밀을 써야 해요. 그런 적이 없다면 누군가 내 자리를 채운 것이니, 더 진행하지 말고 관리자에게 키 절차를 다시 시작해 달라고 해 주세요.`;
  return `키 절차를 이어 가지 못했어요. ${why}`;
}

/** 이 비밀이 절차에 실제로 쓴 것인가: 기록의 내 자리에 있는 통신 키가 이 비밀에서 나오는지 본다. 내 자리가 비어 있으면 null */
export function secretMatchesCeremony(
  electionId: string,
  keygen: KeygenJson,
  index: number,
  secret: string,
): boolean | null {
  const mine = keygen.keys[index];
  if (!mine) return null;
  return dkgRound1(electionId, keygen, index, secret).e === mine.e;
}

/** 이 선거에서 간직할 새 비밀 (32바이트, 16진) */
export const newCeremonySecret = (): string => dkgNewSecret();

/** 선거 정보에서 다시 계산한 선거 공개키 (16진 64자). 전원 방식과 문턱 방식 모두 된다. */
export const electionKeyHex = (election: ElectionJson): string => electionPublicKey(election);
