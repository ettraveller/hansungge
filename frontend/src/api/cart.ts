import { authed } from '@/api/authedClient';
import { api } from '@/api/client';
import type { Cart } from '@/types/cart';

/**
 * 장바구니 API. 비회원 미리보기 하나를 빼고 전부 로그인 필요.
 *
 * <p><b>금액을 보내지 않는다.</b> 서버가 담는 순간 계산해 기록하고, 조회할 때마다 현재
 * 시세로 다시 계산한다 (원칙 P1). 그래서 이 파일에 가격 파라미터가 하나도 없다.
 *
 * <p>변경 API 는 모두 장바구니 <b>전체</b>를 돌려준다. 한 줄만 받아 화면에서 합계를
 * 다시 맞추면 서버 계산과 갈라진다.
 */

export function fetchCart() {
  return authed<Cart>('/api/v1/cart');
}

/** 헤더 배지용. 가격 계산 없이 줄 수만 센다. */
export function fetchCartCount() {
  return authed<{ count: number }>('/api/v1/cart/count');
}

export function addToCart(input: { productId: number; optionId?: number | null; quantity: number }) {
  return authed<Cart>('/api/v1/cart/items', { method: 'POST', body: input });
}

/** 증감이 아니라 절대 수량이다. 중복 요청에도 수량이 두 번 늘지 않는다. */
export function changeCartQuantity(itemId: number, quantity: number) {
  return authed<Cart>(`/api/v1/cart/items/${itemId}`, { method: 'PATCH', body: { quantity } });
}

export function removeCartItem(itemId: number) {
  return authed<Cart>(`/api/v1/cart/items/${itemId}`, { method: 'DELETE' });
}

export function clearCart() {
  return authed<Cart>('/api/v1/cart', { method: 'DELETE' });
}

/**
 * 비회원 장바구니 미리보기 — 로그인 없이 부른다.
 *
 * <p>쿠키에 담아 둔 상품·옵션·수량을 보내면 서버가 지금 시세로 계산한 장바구니를
 * 회원 장바구니와 <b>같은 모양</b>으로 돌려준다. 서버에 저장되는 것은 없다.
 * 줄의 {@code id} 는 비어 있다 — 저장된 줄이 아니다.
 */
export function previewGuestCart(
  items: { productId: number; optionId?: number | null; quantity: number }[],
) {
  return api.post<Cart>('/api/v1/cart/guest-preview', { body: { items } });
}
