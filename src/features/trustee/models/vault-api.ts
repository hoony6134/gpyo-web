import { api } from '@/common/lib';

import { type PasskeyWrap, type PhraseWrap } from './escrow';

/** GET /me/key-vault. 암호문은 없다. */
export type VaultInfo = {
  format: string;
  passkey: { credentialId: string; prfSalt: string; gen: number; setAt: string } | null;
  phrase: { publicKey: string; tag: string | null; gen: number; setAt: string } | null;
  escrows: EscrowSummary[];
};
export type EscrowSummary = {
  electionId: string;
  title: string;
  status: string;
  index: number;
  h: string;
  /** 등록된 공개키의 보관분인지 */
  registered: boolean;
  passkey: boolean;
  passkeyVerifiedAt: string | null;
  phraseVerifiedAt: string | null;
  updatedAt: string;
};
export type EscrowBlob = {
  format: string;
  electionId: string;
  index: number;
  h: string;
  passkey: PasskeyWrap | null;
  phrase: PhraseWrap;
  passkeyVerifiedAt: string | null;
  phraseVerifiedAt: string | null;
  updatedAt: string;
};
export type VaultExpect = { passkeyGen: number; phraseGen: number };
export type VaultPut = {
  expect: VaultExpect;
  passkey?: { credentialId: string; prfSalt: string };
  phrase?: { publicKey: string };
  phraseTag?: string;
  escrows: { electionId: string; h: string; passkey?: PasskeyWrap; phrase?: PhraseWrap }[];
};

export type VaultApi = {
  get: () => Promise<VaultInfo>;
  put: (body: VaultPut) => Promise<VaultInfo>;
  /** 보관소를 비운다. 초안 선거에 낸 공개키도 함께 거둬진다 */
  reset: () => Promise<VaultInfo>;
  allEscrows: () => Promise<EscrowBlob[]>;
  getEscrow: (electionId: string, h?: string) => Promise<EscrowBlob>;
  putEscrow: (
    electionId: string,
    body: { expect: VaultExpect; h: string; passkey?: PasskeyWrap; phrase: PhraseWrap },
  ) => Promise<EscrowBlob>;
  markVerified: (
    electionId: string,
    body: { h: string; factor: 'passkey' | 'phrase' },
  ) => Promise<EscrowBlob>;
};

const enc = encodeURIComponent;
const escrow = (id: string) => `/elections/${enc(id)}/trustees/me/escrow`;

/** gpyo-api 의 키 보관소. 본인의 것만 오간다. */
export const vaultApi: VaultApi = {
  get: () => api.get('/me/key-vault'),
  put: (body) => api.put('/me/key-vault', body),
  reset: () => api.delete('/me/key-vault'),
  allEscrows: () => api.get('/me/key-vault/escrows'),
  getEscrow: (id, h) => api.get(escrow(id) + (h ? `?h=${enc(h)}` : '')),
  putEscrow: (id, body) => api.put(escrow(id), body),
  markVerified: (id, body) => api.post(`${escrow(id)}/verified`, body),
};
