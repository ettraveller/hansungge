'use client';

import { useCartCount } from '@/hooks/useCart';
import { useUserSession } from '@/hooks/useUserSession';
import { useGuestCartStore } from '@/stores/useGuestCartStore';
import styles from './ShopLayout.module.css';

/**
 * 헤더 장바구니 개수.
 *
 * <p>비로그인 상태에서는 <b>쿠키에 담아 둔 줄 수</b>다 (비회원 장바구니). 서버 조회는
 * 나가지 않는다(훅이 enabled 로 막는다). 쿠키는 화면이 뜬 뒤에 읽으므로 서버가 그린
 * HTML 에는 늘 배지가 없다.
 *
 * <p>헤더에서 이 숫자만 클라이언트 컴포넌트로 떼어낸 이유는 카테고리 링크를 서버
 * HTML 에 남겨 두기 위해서다 — 헤더를 통째로 'use client' 로 만들면 검색엔진이
 * 사이트 구조를 읽지 못한다.
 */
export function HeaderCartBadge() {
  const { isAuthenticated } = useUserSession();
  const { data } = useCartCount();
  const guestCount = useGuestCartStore((s) => s.lines.length);
  const count = isAuthenticated ? (data?.count ?? 0) : guestCount;

  // 0 은 그리지 않는다. 빈 장바구니에 붙은 배지는 알려주는 것이 없으면서
  // 뭔가 담긴 것처럼 시선을 끈다.
  if (count === 0) return null;

  return (
    <span className={styles.cartBadge} aria-label={`장바구니 ${count}건`}>
      {count}
    </span>
  );
}
