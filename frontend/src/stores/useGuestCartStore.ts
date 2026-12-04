import { create } from 'zustand';

import { readCookie, removeCookie, writeCookie } from '@/utils/cookies';

/**
 * 쿠키 동의와 비회원 장바구니 (2026-12-03 고객사 요청).
 *
 * <h2>비회원 장바구니는 쿠키에만 있다</h2>
 * 로그인하지 않은 손님이 담은 것은 서버에 가지 않는다 — 브라우저 쿠키에 <b>상품·옵션·
 * 수량</b>만 적어 둔다. 금액은 적지 않는다. 쿠키는 손님이 고칠 수 있는 값이고, 금액은
 * 볼 때마다 서버가 계산한다 (원칙 P1). 로그인하면 이 줄들이 회원 장바구니로 옮겨지고
 * 쿠키는 지운다 ({@code CookieConsent}).
 *
 * <h2>동의한 손님만 굽는다</h2>
 * 장바구니 쿠키는 「모두 허용」을 고른 뒤에만 쓴다. 「필수만」이면 굽지 않고, 담으려 할 때
 * 한 번 더 묻는다. 동의 쿠키 자체는 선택을 기억하는 데 꼭 필요한 값이라 그냥 굽는다.
 *
 * <h2>처음에는 비어 있다</h2>
 * 서버가 그린 HTML 과 브라우저의 첫 렌더가 같아야 해서, 쿠키는 화면이 뜬 뒤에
 * {@link GuestCartState.hydrate} 로 읽는다. 그 전까지 {@code ready} 는 false 다.
 */

export type CookieConsent = 'all' | 'essential';

export interface GuestCartLine {
  productId: number;
  /** null 이면 기본 옵션. 서버가 미리보기에서 실제 옵션으로 채워 준다 */
  optionId: number | null;
  quantity: number;
}

const CONSENT_COOKIE = 'hsg_consent';
const CART_COOKIE = 'hsg_cart';
const CONSENT_DAYS = 365;
const CART_DAYS = 30;

/** 줄 수 상한. 쿠키 하나가 4KB 를 넘지 못하고, 서버({@code GuestCartPreviewRequest})도 같은 값이다 */
export const GUEST_CART_MAX_LINES = 20;
/** 한 줄 수량 상한. 백엔드 {@code CartItem.MAX_QUANTITY} 와 같다 */
export const GUEST_CART_MAX_QUANTITY = 99;

function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** 쿠키는 손님이 고칠 수 있다 — 모양이 맞는 줄만 받는다. */
function parseLines(raw: string | null): GuestCartLine[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const lines: GuestCartLine[] = [];
    for (const entry of parsed) {
      if (lines.length >= GUEST_CART_MAX_LINES) break;
      if (typeof entry !== 'object' || entry === null) continue;
      const { p, o, q } = entry as { p?: unknown; o?: unknown; q?: unknown };
      if (!isId(p) || !(o == null || isId(o)) || !isId(q)) continue;
      lines.push({
        productId: p,
        optionId: o ?? null,
        quantity: Math.min(q, GUEST_CART_MAX_QUANTITY),
      });
    }
    return lines;
  } catch {
    return [];
  }
}

function persist(lines: GuestCartLine[]): void {
  if (lines.length === 0) {
    removeCookie(CART_COOKIE);
    return;
  }
  const compact = lines.map((l) => ({ p: l.productId, o: l.optionId, q: l.quantity }));
  writeCookie(CART_COOKIE, JSON.stringify(compact), CART_DAYS);
}

const sameLine = (a: GuestCartLine, productId: number, optionId: number | null) =>
  a.productId === productId && a.optionId === optionId;

interface GuestCartState {
  /** 쿠키를 읽었는가. false 인 동안에는 「동의 안 함」으로 판단하면 안 된다 */
  ready: boolean;
  /** null = 아직 고르지 않았다 */
  consent: CookieConsent | null;
  lines: GuestCartLine[];

  hydrate: () => void;
  setConsent: (consent: CookieConsent) => void;
  /**
   * 담는다. 같은 상품·옵션이면 수량을 더한다 (회원 장바구니와 같은 동작).
   *
   * @returns 'ok' | 'no-consent'(동의가 없어 굽지 않았다) | 'full'(줄 수 상한)
   */
  add: (line: GuestCartLine) => 'ok' | 'no-consent' | 'full';
  setQuantity: (productId: number, optionId: number | null, quantity: number) => void;
  remove: (productId: number, optionId: number | null) => void;
  /** 서버가 돌려준 줄로 바꿔 적는다 — 사라진 상품이 빠지고 기본 옵션이 채워진다 */
  replace: (lines: GuestCartLine[]) => void;
  clear: () => void;
  /**
   * 주문한 줄을 지운다 — 비회원 주문이 끝난 뒤.
   *
   * <p>통째로 비우지 않는다. 주문서를 만든 뒤에 다른 상품을 담았을 수 있다
   * (회원 장바구니의 {@code clearOrdered} 와 같은 이유).
   */
  removeOrdered: (items: { productId: number; optionId?: number | null }[]) => void;
}

export const useGuestCartStore = create<GuestCartState>((set, get) => ({
  ready: false,
  consent: null,
  lines: [],

  hydrate: () => {
    if (get().ready) return;
    const raw = readCookie(CONSENT_COOKIE);
    const consent: CookieConsent | null = raw === 'all' || raw === 'essential' ? raw : null;
    // 동의가 없는데 장바구니 쿠키가 남아 있으면 읽지 않고 지운다.
    const lines = consent === 'all' ? parseLines(readCookie(CART_COOKIE)) : [];
    if (consent !== 'all') removeCookie(CART_COOKIE);
    set({ ready: true, consent, lines });
  },

  setConsent: (consent) => {
    writeCookie(CONSENT_COOKIE, consent, CONSENT_DAYS);
    if (consent !== 'all') {
      removeCookie(CART_COOKIE);
      set({ consent, lines: [] });
      return;
    }
    set({ consent });
  },

  add: (line) => {
    const { consent, lines } = get();
    if (consent !== 'all') return 'no-consent';

    const existing = lines.find((l) => sameLine(l, line.productId, line.optionId));
    if (!existing && lines.length >= GUEST_CART_MAX_LINES) return 'full';

    const next = existing
      ? lines.map((l) =>
          l === existing
            ? { ...l, quantity: Math.min(l.quantity + line.quantity, GUEST_CART_MAX_QUANTITY) }
            : l,
        )
      : [...lines, { ...line, quantity: Math.min(line.quantity, GUEST_CART_MAX_QUANTITY) }];
    persist(next);
    set({ lines: next });
    return 'ok';
  },

  setQuantity: (productId, optionId, quantity) => {
    if (quantity < 1 || quantity > GUEST_CART_MAX_QUANTITY) return;
    const next = get().lines.map((l) =>
      sameLine(l, productId, optionId) ? { ...l, quantity } : l,
    );
    persist(next);
    set({ lines: next });
  },

  remove: (productId, optionId) => {
    const next = get().lines.filter((l) => !sameLine(l, productId, optionId));
    persist(next);
    set({ lines: next });
  },

  replace: (lines) => {
    if (get().consent !== 'all') return;
    const next = lines.slice(0, GUEST_CART_MAX_LINES);
    persist(next);
    set({ lines: next });
  },

  clear: () => {
    removeCookie(CART_COOKIE);
    set({ lines: [] });
  },

  removeOrdered: (items) => {
    // 쿠키의 옵션이 비어 있는 줄(기본 옵션)은 상품만 맞아도 지운다 — 주문에는 서버가
    // 채운 실제 옵션이 적혀 있어 그대로는 맞지 않는다.
    const next = get().lines.filter(
      (l) =>
        !items.some(
          (i) => i.productId === l.productId && (l.optionId == null || l.optionId === (i.optionId ?? null)),
        ),
    );
    if (next.length === get().lines.length) return;
    persist(next);
    set({ lines: next });
  },
}));
