import { useSyncExternalStore } from 'react';

/**
 * 비회원 주문 세션 — 문자 인증을 통과하고 받은 토큰.
 *
 * <h2>탭 하나에서만 산다</h2>
 * {@code sessionStorage} 에 둔다. 탭을 닫으면 사라지고, 다른 탭에는 보이지 않는다.
 * 이 토큰으로 주문 내역(주소·연락처)이 열리므로 공용 PC 에 남지 않아야 한다.
 * 결제창(토스)으로 갔다가 돌아오는 것은 같은 탭의 이동이라 그대로 남는다.
 *
 * <h2>QA 와 운영이 섞이지 않게 한다</h2>
 * QA 는 같은 도메인의 {@code /qa} 아래에서 돈다. sessionStorage 는 도메인 단위라
 * 이름에 기준 경로를 붙인다 ({@code utils/cookies} 와 같은 이유).
 */
export interface GuestSession {
  token: string;
  /** 인증된 휴대폰번호 (숫자만) */
  phone: string;
  /** 만료 시각 (ms) */
  expiresAt: number;
}

const SUFFIX = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/[^A-Za-z0-9]/g, '');
const KEY = SUFFIX ? `hsg.guest-order.${SUFFIX}` : 'hsg.guest-order';

/** 만료 직전의 토큰으로 주문서를 쓰기 시작하지 않게 조금 일찍 끊는다. */
const EARLY_MS = 60_000;

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedValue: GuestSession | null = null;

function parse(raw: string | null): GuestSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<GuestSession>;
    if (
      typeof value.token === 'string' &&
      typeof value.phone === 'string' &&
      typeof value.expiresAt === 'number' &&
      value.expiresAt - EARLY_MS > Date.now()
    ) {
      return { token: value.token, phone: value.phone, expiresAt: value.expiresAt };
    }
  } catch {
    /* 모양이 아니면 없는 것으로 본다 */
  }
  return null;
}

function read(): GuestSession | null {
  if (typeof window === 'undefined') return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
  // useSyncExternalStore 는 같은 값이면 같은 객체를 받아야 한다 — 매번 새 객체를
  // 주면 끝없이 다시 그린다. 원문이 같으면 앞에서 만든 것을 돌려준다.
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedValue = parse(raw);
  } else if (cachedValue && cachedValue.expiresAt - EARLY_MS <= Date.now()) {
    cachedValue = null;
  }
  return cachedValue;
}

function emit() {
  for (const listener of listeners) listener();
}

export const guestSession = {
  read,

  save(input: { token: string; phone: string; expiresInSeconds: number }): void {
    const value: GuestSession = {
      token: input.token,
      phone: input.phone,
      expiresAt: Date.now() + input.expiresInSeconds * 1000,
    };
    try {
      window.sessionStorage.setItem(KEY, JSON.stringify(value));
    } catch {
      // 저장이 막힌 브라우저(시크릿 일부)에서는 이 화면에서만 쓴다.
      cachedRaw = JSON.stringify(value);
      cachedValue = value;
    }
    emit();
  },

  clear(): void {
    try {
      window.sessionStorage.removeItem(KEY);
    } catch {
      /* 지우지 못해도 만료되면 버려진다 */
    }
    cachedRaw = null;
    cachedValue = null;
    emit();
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 지금의 비회원 세션. 없거나 만료됐으면 null. 서버 렌더링에서는 항상 null 이다. */
export function useGuestSession(): GuestSession | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
