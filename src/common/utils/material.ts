// 후보(선택지)에 붙이는 참고 자료. 파일이 아니라 제목이 붙은 링크다 (gpyo-docs/API.md 의 "참고 자료").
// 규칙은 gpyo-api 의 src/elections/materials.ts 와 같게 맞춘다. 최종 판정은 서버가 한다.

export const MATERIAL_KINDS = ['POLICY', 'POSTER', 'OTHER'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];
export type Material = { kind: MaterialKind; title: string; url: string };

export const MATERIAL_KIND_LABEL: Record<MaterialKind, string> = {
  POLICY: '정책자료집',
  POSTER: '포스터',
  OTHER: '기타 자료',
};

export const MAX_MATERIALS = 10;
export const MAX_MATERIAL_TITLE = 80;
export const MAX_MATERIAL_URL = 2000;

export type MaterialIssue = { field: 'kind' | 'title' | 'url'; message: string };

const isKind = (v: unknown): v is MaterialKind =>
  (MATERIAL_KINDS as readonly unknown[]).includes(v);

/**
 * 자료 하나를 확인한다. 맞으면 서버가 저장할 모양(제목은 앞뒤 공백을 떼고, 주소는 해석한 모양)을,
 * 틀리면 어느 칸이 왜 틀렸는지를 돌려준다. https 주소만 받는다(javascript:, data:, http: 는 받지 않는다).
 */
export function parseMaterial(raw: unknown): Material | MaterialIssue {
  if (typeof raw !== 'object' || raw === null)
    return { field: 'kind', message: '자료의 형식이 올바르지 않아요.' };
  const { kind, title, url } = raw as Record<string, unknown>;
  if (!isKind(kind)) return { field: 'kind', message: '자료의 종류를 골라 주세요.' };
  const name = typeof title === 'string' ? title.trim() : '';
  if (!name) return { field: 'title', message: '제목을 적어 주세요.' };
  if (name.length > MAX_MATERIAL_TITLE)
    return { field: 'title', message: `제목은 ${MAX_MATERIAL_TITLE}자까지 적을 수 있어요.` };
  const input = typeof url === 'string' ? url.trim() : '';
  if (!input) return { field: 'url', message: '주소를 적어 주세요.' };
  const tooLong: MaterialIssue = {
    field: 'url',
    message: `주소는 ${MAX_MATERIAL_URL}자까지 적을 수 있어요.`,
  };
  if (input.length > MAX_MATERIAL_URL) return tooLong;
  if (/\s/.test(input)) return { field: 'url', message: '주소에 공백이 들어 있어요.' };
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return /^[a-z][a-z0-9+.-]*:/i.test(input)
      ? { field: 'url', message: '주소가 올바르지 않아요.' }
      : { field: 'url', message: '주소는 https:// 로 시작해야 해요.' };
  }
  if (parsed.protocol !== 'https:')
    return { field: 'url', message: '주소는 https:// 로 시작해야 해요.' };
  if (!/^https:\/\//i.test(input) || !parsed.hostname)
    return { field: 'url', message: '주소가 올바르지 않아요.' };
  if (parsed.username || parsed.password)
    return { field: 'url', message: '주소에 계정 정보를 넣을 수 없어요.' };
  if (parsed.href.length > MAX_MATERIAL_URL) return tooLong;
  return { kind, title: name, url: parsed.href };
}

export const isMaterial = (v: Material | MaterialIssue): v is Material => 'url' in v;

/** 서버에서 받은 목록에서 규칙에 맞는 자료만 고른다. 화면은 이 결과로만 링크를 만든다. */
export function safeMaterials(raw: unknown): Material[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_MATERIALS).map(parseMaterial).filter(isMaterial);
}

/** 링크에 적는 글. 제목이 종류 이름과 같으면 한 번만 적는다. */
export function materialText(m: Material): string {
  const kind = MATERIAL_KIND_LABEL[m.kind];
  return m.title === kind ? kind : `${kind} · ${m.title}`;
}
