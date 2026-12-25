/** 서버가 돌려준 오류. 본문은 `{ code, message }` (API.md 공통 규약). */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  /** 본문에 code, message 말고 더 실린 값 (예: 명단 삭제를 막는 선거 목록) */
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  const body = parseJson(text);
  if (!res.ok) {
    const { code, message, ...details } = (
      body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    ) as Record<string, unknown>;
    throw new HttpError(
      res.status,
      typeof code === 'string' ? code : 'UNKNOWN',
      typeof message === 'string' ? message : '요청을 처리하지 못했어요.',
      details,
    );
  }
  return body as T;
}

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export const isHttpError = (e: unknown, status?: number, code?: string): e is HttpError =>
  e instanceof HttpError &&
  (status === undefined || e.status === status) &&
  (code === undefined || e.code === code);

export function errorMessage(e: unknown): string {
  if (e instanceof HttpError) return e.message;
  if (e instanceof TypeError) return '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
  if (e instanceof Error && e.message) return e.message;
  return '알 수 없는 오류가 났어요.';
}
