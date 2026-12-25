import { trusteeKeygen } from 'gpyo-crypto';

/** 개표 위원이 내려받아 보관하는 비밀키 파일. 서버로 보내지 않는다. */
export type TrusteeKeyFile = {
  format: 'gpyo-trustee-key/v1';
  electionId: string;
  index: number;
  /** 비밀키 */
  x: string;
  /** 공개키 (어느 선거·몇 번째 위원의 키인지 맞춰 보는 데 쓴다) */
  h: string;
};

export type TrusteePublic = { h: string; pok: { c: string; z: string } };

/** [개표 위원의 기기] 키 쌍을 만든다. `file` 은 내려받고, `pub` 만 서버에 낸다. */
export function generateTrusteeKey(
  electionId: string,
  index: number,
): { file: TrusteeKeyFile; pub: TrusteePublic } {
  const { x, pub } = trusteeKeygen(electionId, index);
  return { file: { format: 'gpyo-trustee-key/v1', electionId, index, x, h: pub.h }, pub };
}

export const keyFileName = (file: Pick<TrusteeKeyFile, 'electionId' | 'index'>) =>
  `gpyo-trustee-key-${file.electionId}-${file.index}.json`;

/** 올린 비밀키 파일을 읽고, 이 선거·이 위원의 키가 맞는지 확인한다. */
export function parseKeyFile(
  text: string,
  expect: { electionId: string; trustees: { h: string }[] },
): TrusteeKeyFile {
  let v: Partial<TrusteeKeyFile>;
  try {
    v = JSON.parse(text) as Partial<TrusteeKeyFile>;
  } catch {
    throw new Error('비밀키 파일을 읽지 못했어요.');
  }
  const hex = /^[0-9a-f]{64}$/;
  if (
    v?.format !== 'gpyo-trustee-key/v1' ||
    typeof v.electionId !== 'string' ||
    !Number.isInteger(v.index) ||
    !hex.test(v.x ?? '') ||
    !hex.test(v.h ?? '')
  )
    throw new Error('지표의 개표 위원 비밀키 파일이 아니에요.');
  if (v.electionId !== expect.electionId) throw new Error('다른 선거의 비밀키 파일이에요.');
  if (expect.trustees[v.index!]?.h !== v.h)
    throw new Error('이 선거에 등록된 공개키와 맞지 않는 파일이에요.');
  return v as TrusteeKeyFile;
}
