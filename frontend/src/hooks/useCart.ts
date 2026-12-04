'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import * as cartApi from '@/api/cart';
import { useUserSession } from '@/hooks/useUserSession';
import { useGuestCartStore, type GuestCartLine } from '@/stores/useGuestCartStore';
import type { Cart } from '@/types/cart';

export const cartKeys = {
  all: ['cart'] as const,
  detail: () => [...cartKeys.all, 'detail'] as const,
  count: () => [...cartKeys.all, 'count'] as const,
  guest: (lines: GuestCartLine[]) => [...cartKeys.all, 'guest', lines] as const,
};

/**
 * 장바구니 조회.
 *
 * <p>{@code staleTime: 0} 이다. 장바구니 금액은 <b>시세에 따라 매번 달라지는 값</b>이라
 * 캐시해 두면 화면에 옛 가격이 남는다. 다시 열 때마다 서버가 계산한 지금 값을 받는다.
 */
export function useCart() {
  const { isAuthenticated } = useUserSession();
  return useQuery({
    queryKey: cartKeys.detail(),
    queryFn: cartApi.fetchCart,
    enabled: isAuthenticated,
    staleTime: 0,
  });
}

/**
 * 비회원 장바구니 — 쿠키의 줄을 서버에 보내 금액이 붙은 장바구니로 받는다.
 *
 * <p>쿠키에는 상품·옵션·수량뿐이다. 금액·상품명·주문 가능 여부는 전부 서버가 준다
 * (원칙 P1). 줄이 바뀌면 키가 바뀌어 다시 묻는데, 그 사이에는 앞의 응답을 그대로
 * 보여 준다 — 수량 버튼을 누를 때마다 목록이 사라졌다 나타나면 화면이 출렁인다.
 */
export function useGuestCart() {
  const { restored, isAuthenticated } = useUserSession();
  const ready = useGuestCartStore((s) => s.ready);
  const lines = useGuestCartStore((s) => s.lines);
  return useQuery({
    queryKey: cartKeys.guest(lines),
    queryFn: () => cartApi.previewGuestCart(lines),
    enabled: restored && !isAuthenticated && ready && lines.length > 0,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

/**
 * 비회원 장바구니를 회원 장바구니로 옮긴다 — 로그인·가입 직후 한 번.
 *
 * <p>재주문과 같은 이유로 하나씩 차례로 보내고, 한 줄이 막혀도(품절·상한) 멈추지
 * 않는다. 옮기지 못한 줄을 쿠키에 남겨 두면 로그인할 때마다 다시 시도하므로, 끝나면
 * 쿠키를 통째로 지운다.
 */
export function useMergeGuestCart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (lines: GuestCartLine[]) => {
      let cart: Cart | null = null;
      for (const line of lines) {
        try {
          cart = await cartApi.addToCart(line);
        } catch {
          // 담지 못한 줄은 넘어간다. 상품 화면에서 이유를 볼 수 있다.
        }
      }
      return cart;
    },
    onSuccess: (cart) => {
      if (cart) {
        queryClient.setQueryData(cartKeys.detail(), cart);
        queryClient.setQueryData(cartKeys.count(), { count: cart.itemCount });
      }
      void queryClient.invalidateQueries({ queryKey: cartKeys.all });
    },
  });
}

/** 헤더 배지. 가격 계산을 돌리지 않는 가벼운 조회라 조금 오래 두어도 된다. */
export function useCartCount() {
  const { isAuthenticated } = useUserSession();
  return useQuery({
    queryKey: cartKeys.count(),
    queryFn: cartApi.fetchCartCount,
    enabled: isAuthenticated,
    staleTime: 30_000,
  });
}

/** 변경 API 는 장바구니 전체를 돌려주므로 그대로 캐시에 넣는다 — 재조회가 필요 없다. */
function useCartMutation<TArgs>(fn: (args: TArgs) => Promise<Cart>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (cart) => {
      queryClient.setQueryData(cartKeys.detail(), cart);
      queryClient.setQueryData(cartKeys.count(), { count: cart.itemCount });
    },
  });
}

export function useAddToCart() {
  return useCartMutation(cartApi.addToCart);
}

/** 재주문 한 줄. 주문 항목에서 그대로 뽑는다 */
export interface ReorderLine {
  productId: number;
  optionId?: number | null;
  quantity: number;
}

/**
 * 주문에 들어 있던 상품을 한꺼번에 장바구니로 옮긴다 (재주문).
 *
 * <h2>하나씩 차례로 보낸다</h2>
 * 장바구니 API 는 매번 <b>장바구니 전체</b>를 돌려준다. 동시에 보내면 먼저 끝난 응답이
 * 나중 것을 덮어써, 방금 담은 줄이 화면에서 사라진 것처럼 보인다.
 *
 * <h2>하나가 막혀도 멈추지 않는다</h2>
 * 품절·판매중지된 줄은 서버가 거절한다. 거기서 끊으면 나머지도 못 담는다. 끝까지 시도한 뒤
 * 몇 개가 담겼는지 돌려주고, 부른 쪽이 그 숫자로 안내한다.
 *
 * <p>규격({@code optionId})을 함께 보낸다. 상품 id 만 보내면 7.5g 을 샀던 사람이
 * 3.75g 을 담게 된다.
 */
export function useReorder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (lines: ReorderLine[]) => {
      let cart: Cart | null = null;
      let added = 0;

      for (const line of lines) {
        try {
          cart = await cartApi.addToCart(line);
          added += 1;
        } catch {
          // 어느 줄이 막혔는지는 장바구니 화면이 이유와 함께 보여준다. 여기서는 숫자만 센다.
        }
      }

      return { cart, added, failed: lines.length - added };
    },
    onSuccess: ({ cart }) => {
      if (!cart) return;
      queryClient.setQueryData(cartKeys.detail(), cart);
      queryClient.setQueryData(cartKeys.count(), { count: cart.itemCount });
    },
  });
}

export function useChangeCartQuantity() {
  return useCartMutation(({ itemId, quantity }: { itemId: number; quantity: number }) =>
    cartApi.changeCartQuantity(itemId, quantity),
  );
}

export function useRemoveCartItem() {
  return useCartMutation((itemId: number) => cartApi.removeCartItem(itemId));
}

export function useClearCart() {
  return useCartMutation(() => cartApi.clearCart());
}
