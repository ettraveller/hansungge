import { request, type RequestOptions } from '@/api/client';
import { guestSession } from '@/stores/guestSession';
import { ApiError } from '@/types/api';
import type { Order, OrderCreateInput, OrderPage } from '@/types/order';

/**
 * 비회원 주문 API — 문자 인증과, 그 인증으로 여는 주문.
 *
 * <p>회원 API({@code authedClient})와 길이 다르다. 저쪽은 {@code Authorization} 헤더와
 * 재발급 쿠키를 쓰고, 이쪽은 {@code X-Guest-Token} 하나다. 재발급은 없다 — 만료되면
 * 문자 인증을 다시 받는다.
 */

/** 비회원 토큰을 실어 보낸다. 401 이면 세션을 지운다 — 화면이 다시 인증받게 한다. */
export async function guestRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const session = guestSession.read();
  try {
    return await request<T>(path, {
      ...options,
      headers: { ...options.headers, ...(session ? { 'X-Guest-Token': session.token } : {}) },
      cache: 'no-store',
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) guestSession.clear();
    throw error;
  }
}

/** 지금 비회원 주문을 받는가 (서버가 문자를 보낼 수 있는가). */
export function fetchGuestAvailability() {
  return request<{ available: boolean }>('/api/v1/guest/availability', { cache: 'no-store' });
}

export function sendGuestCode(phone: string) {
  return request<void>('/api/v1/guest/verification/send', { method: 'POST', body: { phone } });
}

/** 인증번호를 확인하고 세션을 연다. */
export async function confirmGuestCode(phone: string, code: string) {
  const result = await request<{ token: string; expiresInSeconds: number; phone: string }>(
    '/api/v1/guest/verification/confirm',
    { method: 'POST', body: { phone, code } },
  );
  guestSession.save(result);
  return result;
}

export interface GuestOrderInput {
  ordererName: string;
  ordererEmail?: string;
  /** 무엇을 사는지만 보낸다. 금액은 서버가 계산한다 (원칙 P1) */
  items: { productId: number; optionId: number | null; quantity: number }[];
  termsConsent: boolean;
  privacyConsent: boolean;
  /** 배송지·결제수단·환불규정 동의 — 회원 주문서와 같은 모양 */
  order: OrderCreateInput;
}

export function createGuestOrder(input: GuestOrderInput) {
  return guestRequest<Order>('/api/v1/guest/orders', { method: 'POST', body: input });
}

export function fetchGuestOrders(page = 0, size = 10) {
  return guestRequest<OrderPage>(`/api/v1/guest/orders?page=${page}&size=${size}`);
}
