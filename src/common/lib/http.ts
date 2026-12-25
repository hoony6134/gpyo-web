/** 서버가 돌려준 오류. 본문은 `{ code, message }` (API.md 공통 규약). */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  const body = parseJson(text);
  if (!res.ok) {
    const err = (body ?? {}) as { code?: unknown; message?: unknown };
    throw new HttpError(
      res.status,
      typeof err.code === 'string' ? err.code : 'UNKNOWN',
      typeof err.message === 'string' ? err.message : '요청을 처리하지 못했어요.',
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
