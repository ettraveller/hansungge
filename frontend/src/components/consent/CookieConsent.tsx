'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { useMergeGuestCart } from '@/hooks/useCart';
import { useUserSession } from '@/hooks/useUserSession';
import { useGuestCartStore } from '@/stores/useGuestCartStore';
import styles from './CookieConsent.module.css';

/**
 * 쿠키 동의 띠 — 쇼핑몰 화면 아래에 한 번 뜬다 (2026-12-03 고객사 요청).
 *
 * <h2>무엇을 묻는가</h2>
 * 로그인 유지 쿠키는 사이트가 돌아가는 데 꼭 필요해서 묻지 않고 쓴다. 묻는 것은
 * <b>비회원 장바구니 쿠키</b>다 — 로그인하지 않은 손님이 담은 상품을 브라우저에 적어
 * 두는 값이다. 「필수만」을 골라도 사이트는 그대로 쓸 수 있고, 장바구니에 담으려 할 때
 * 한 번 더 묻는다({@code CartCookieDialog}).
 *
 * <h2>화면을 그리는 것 말고 하는 일</h2>
 * 쇼핑몰 레이아웃에 한 번만 놓이는 자리라, 쿠키를 읽어 스토어에 올리는 일과 로그인
 * 직후 비회원 장바구니를 회원 장바구니로 옮기는 일도 여기서 한다. 로그인이 끝나는 길이
 * 여러 개(비밀번호·인증번호·소셜·가입 완료)라 길마다 두지 않고 「로그인된 것이 보이는
 * 순간」 한 곳에서 본다 — SessionBootstrap 이 로그아웃을 보는 것과 같은 방식이다.
 */
export function CookieConsent() {
  const ready = useGuestCartStore((s) => s.ready);
  const consent = useGuestCartStore((s) => s.consent);
  const lines = useGuestCartStore((s) => s.lines);
  const hydrate = useGuestCartStore((s) => s.hydrate);
  const setConsent = useGuestCartStore((s) => s.setConsent);
  const clear = useGuestCartStore((s) => s.clear);

  const { isAuthenticated } = useUserSession();
  const { mutate: merge } = useMergeGuestCart();
  const merging = useRef(false);

  // 쿠키는 화면이 뜬 뒤에 읽는다 — 서버가 그린 HTML 과 첫 렌더가 같아야 한다.
  useEffect(() => {
    hydrate();
  }, [hydrate]);

  /*
   * 로그인된 것이 보이면 비회원 장바구니를 옮긴다.
   *
   * 쿠키를 먼저 지우고 보낸다. 보내는 도중 화면이 새로 열리면(소셜 로그인 복귀 등)
   * 남아 있는 쿠키로 같은 줄을 한 번 더 담아 수량이 두 배가 된다 — 담기는 더하는
   * 동작이다. 덜 담기는 쪽이 더 담기는 쪽보다 낫다.
   */
  useEffect(() => {
    if (!ready || !isAuthenticated || lines.length === 0 || merging.current) return;
    merging.current = true;
    const snapshot = lines;
    clear();
    merge(snapshot, {
      onSettled: () => {
        merging.current = false;
      },
    });
  }, [ready, isAuthenticated, lines, clear, merge]);

  if (!ready || consent !== null) return null;

  return (
    <section className={styles.bar} aria-label="쿠키 사용 안내">
      <p className={styles.text}>
        한성금거래소는 로그인 유지에 꼭 필요한 쿠키와, 로그인 없이 장바구니에 담은 상품을
        기억하는 쿠키를 사용합니다. 자세한 내용은{' '}
        <Link href="/privacy">개인정보처리방침</Link>에서 확인하실 수 있습니다.
      </p>
      <div className={styles.buttons}>
        <button type="button" className={styles.essential} onClick={() => setConsent('essential')}>
          필수만
        </button>
        <button type="button" className={styles.all} onClick={() => setConsent('all')}>
          모두 허용
        </button>
      </div>
    </section>
  );
}
