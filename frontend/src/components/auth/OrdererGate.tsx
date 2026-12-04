'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useEffect, type CSSProperties, type ReactNode } from 'react';

import { fetchGuestAvailability } from '@/api/guest';
import { GuestVerifyPanel } from '@/components/auth/GuestVerifyPanel';
import { useUserSession } from '@/hooks/useUserSession';
import { guestSession, useGuestSession } from '@/stores/guestSession';
import styles from '@/components/auth/auth.module.css';

/**
 * 주문 화면의 문지기 — <b>회원이거나, 휴대폰 인증을 마친 비회원</b>만 안쪽을 본다.
 *
 * <p>{@code RequireMember} 와 달리 로그인 화면으로 보내 버리지 않는다. 그 자리에서
 * 두 길을 보여 준다 — 로그인하거나, 비회원으로 휴대폰 인증을 받거나. 인증을 마치면
 * 같은 주소에서 안쪽 화면이 그려진다.
 *
 * <p>세션 복원이 끝날 때까지는 아무것도 판단하지 않는다 (이유는 {@code RequireMember}).
 * 로그인한 회원에게 비회원 세션이 남아 있으면 지운다 — 한 사람이 두 주인으로 주문을
 * 여는 일이 없게 한다.
 *
 * @param mode {@code order} 주문하러 온 사람 / {@code lookup} 비회원 주문을 찾으러 온 사람
 */
export function OrdererGate({
  children,
  mode = 'order',
}: {
  children: ReactNode;
  mode?: 'order' | 'lookup';
}) {
  const { restored, isAuthenticated } = useUserSession();
  const guest = useGuestSession();

  // 문자를 보낼 수 없는 환경이면 비회원 길을 내걸지 않는다 — 눌러야만 실패를 아는
  // 버튼을 만들지 않는다.
  const availability = useQuery({
    queryKey: ['guest-order-availability'],
    queryFn: fetchGuestAvailability,
    enabled: restored && !isAuthenticated && guest == null,
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    if (isAuthenticated && guest != null) guestSession.clear();
  }, [isAuthenticated, guest]);

  if (!restored) {
    return <p style={PLACEHOLDER}>확인 중…</p>;
  }
  // lookup 은 비회원 주문을 보는 화면이다. 회원은 마이페이지로 안내한다.
  if (isAuthenticated && mode === 'lookup') {
    return (
      <div className={styles.card} style={NARROW}>
        <p className={styles.sectionNote}>
          로그인하신 회원의 주문은 마이페이지에서 보실 수 있습니다.
        </p>
        <Link className={styles.primary} href="/mypage/orders">
          주문 내역으로
        </Link>
      </div>
    );
  }
  if (isAuthenticated || guest != null) {
    return <>{children}</>;
  }

  const here =
    typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search;
  // window.location 에는 basePath(/qa)가 붙어 있다. next 로 넘길 때는 떼어 준다 —
  // 로그인 화면이 그 값을 router 로 넘기면 basePath 가 한 번 더 붙는다.
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
  const next = base && here.startsWith(base) ? here.slice(base.length) || '/' : here;
  const guestAvailable = availability.data?.available === true;

  return (
    <div style={NARROW}>
      {mode === 'order' && (
        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>회원 주문</h2>
          <p className={styles.sectionNote}>
            로그인하시면 배송지를 저장해 두고 주문 내역을 마이페이지에서 보실 수 있습니다.
          </p>
          <Link
            className={styles.primary}
            href={`/login?reason=required&next=${encodeURIComponent(next)}`}
          >
            로그인하고 주문하기
          </Link>
          <p className={styles.foot}>
            아직 회원이 아니신가요? <Link href="/signup">회원가입</Link>
          </p>
        </section>
      )}

      <section className={styles.card} style={{ marginTop: mode === 'order' ? 16 : 0 }}>
        <h2 className={styles.sectionTitle}>
          {mode === 'order' ? '비회원 주문' : '비회원 주문조회'}
        </h2>
        {availability.isLoading ? (
          <p className={styles.sectionNote}>확인 중…</p>
        ) : guestAvailable ? (
          <>
            <p className={styles.sectionNote}>
              {mode === 'order'
                ? '가입하지 않고 주문합니다. 휴대폰번호를 인증하면 그 번호로 주문하고, 나중에 같은 번호로 주문을 조회할 수 있습니다.'
                : '주문하실 때 인증한 휴대폰번호로 다시 인증하면 그 번호의 비회원 주문을 볼 수 있습니다.'}
            </p>
            <GuestVerifyPanel
              submitLabel={mode === 'order' ? '인증하고 주문하기' : '인증하고 조회하기'}
            />
          </>
        ) : (
          <p className={styles.sectionNote}>
            지금은 비회원 {mode === 'order' ? '주문' : '주문조회'}을 이용할 수 없습니다.
            {mode === 'order' ? ' 로그인 후 주문해 주세요.' : ' 고객센터로 문의해 주세요.'}
          </p>
        )}
      </section>

      {mode === 'lookup' && (
        <p className={styles.foot}>
          회원으로 주문하셨나요? <Link href="/login?next=%2Fmypage%2Forders">로그인</Link>
        </p>
      )}
    </div>
  );
}

const PLACEHOLDER: CSSProperties = {
  padding: '60px 16px',
  textAlign: 'center',
  color: 'var(--gray)',
  fontSize: 14,
};

const NARROW: CSSProperties = {
  maxWidth: 460,
  margin: '0 auto 60px',
};
