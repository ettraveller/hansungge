'use client';

import { useUserSession } from '@/hooks/useUserSession';
import { useGuestSession } from '@/stores/guestSession';

/**
 * 주문 내역으로 가는 주소 — 회원은 마이페이지, 비회원은 비회원 주문조회다.
 *
 * <p>결제·주문 상세 화면은 두 사람이 함께 쓴다. 「주문 내역으로」를 마이페이지로 박아
 * 두면 비회원은 로그인 화면에 닿는다.
 */
export function useOrderPaths() {
  const { isAuthenticated } = useUserSession();
  const guest = useGuestSession();
  const isGuest = !isAuthenticated && guest != null;
  const root = isGuest ? '/guest/orders' : '/mypage/orders';
  return {
    isGuest,
    list: root,
    detail: (orderNo: string | null | undefined) => (orderNo ? `${root}/${orderNo}` : root),
  };
}
