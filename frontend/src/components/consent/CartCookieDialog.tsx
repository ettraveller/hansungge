'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import styles from './CookieConsent.module.css';

/**
 * 「장바구니 쿠키를 허용할까요」 — 동의하지 않은 비회원이 장바구니에 담으려 할 때 뜬다.
 *
 * <p>아래 띠에서 「필수만」을 골랐거나 아직 고르지 않은 손님이다. 말없이 굽지 않고,
 * 담으려는 그 자리에서 왜 필요한지와 함께 묻는다. 거절하면 아무것도 저장하지 않으며,
 * 로그인해서 담는 길을 함께 보여 준다 — 회원 장바구니는 쿠키가 아니라 서버에 있다.
 */
export function CartCookieDialog({
  loginHref,
  onAllow,
  onClose,
}: {
  /** 로그인 화면 주소. 로그인 후 이 상품으로 돌아오게 next 가 실려 있다 */
  loginHref: string;
  onAllow: () => void;
  onClose: () => void;
}) {
  const allowRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    allowRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={styles.dim} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-cookie-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="cart-cookie-title" className={styles.dialogTitle}>
          장바구니 쿠키를 허용할까요?
        </h2>
        <p className={styles.dialogText}>
          로그인하지 않고 담은 상품은 이 브라우저의 쿠키에 30일 동안 저장됩니다. 저장되는
          것은 상품과 수량뿐이며, 로그인하시면 회원 장바구니로 옮겨집니다.
        </p>
        <div className={styles.dialogButtons}>
          <button type="button" className={styles.essential} onClick={onClose}>
            허용 안 함
          </button>
          <button type="button" className={styles.all} onClick={onAllow} ref={allowRef}>
            허용하고 담기
          </button>
        </div>
        <p className={styles.dialogAlt}>
          쿠키 없이 담으시려면 <Link href={loginHref}>로그인</Link>해 주세요.
        </p>
      </div>
    </div>
  );
}
