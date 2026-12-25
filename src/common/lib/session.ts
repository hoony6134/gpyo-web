// 세션 JWT 는 메모리와 sessionStorage 에만 둔다(탭을 닫으면 사라진다). 쿠키는 쓰지 않는다.
export type SessionUser = {
  id: string;
  name: string;
  email?: string;
  studentId?: string | null;
};
export type Session = { token: string; user: SessionUser };

const KEY = 'gpyo.session';
const listeners = new Set<() => void>();
let current: Session | null = load();

function load(): Session | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Session;
    return typeof v?.token === 'string' && v.user ? v : null;
  } catch {
    return null;
  }
}

export const sessionStore = {
  get: () => current,
  set(next: Session | null) {
    current = next;
    try {
      if (next) globalThis.sessionStorage?.setItem(KEY, JSON.stringify(next));
      else globalThis.sessionStorage?.removeItem(KEY);
    } catch {
      // 저장소를 쓸 수 없으면 메모리에만 둔다
    }
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
