'use client';

import Link from 'next/link';

import { Notice } from '@/components/auth/Notice';
import { useGuestOrders } from '@/hooks/useOrder';
import { guestSession, useGuestSession } from '@/stores/guestSession';
import { ApiError } from '@/types/api';
import { formatDateTime, formatKrw, formatPhone } from '@/utils/format';
import styles from '@/views/CheckoutView.module.css';

/**
 * 비회원 주문 목록 — 인증한 휴대폰번호로 한 주문.
 *
 * <p>회원의 주문 내역(탭·기간 검색)만큼 갖추지 않았다. 비회원은 주문이 많지 않고,
 * 이 화면에 오는 이유는 대개 "방금 한 주문이 어떻게 됐나" 하나다. 최신순으로 세우고
 * 누르면 상세로 간다.
 */
export function GuestOrdersView() {
  const guest = useGuestSession();
  const { data, isLoading, error } = useGuestOrders(guest != null);

  if (isLoading) {
    return <p className={styles.loading}>불러오는 중…</p>;
  }

  const orders = data?.content ?? [];

  return (
    <div style={{ maxWidth: 720, margin: '0 auto 60px' }}>
      <p
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 14,
          fontSize: 13,
          color: 'var(--gray)',
        }}
      >
        <span>
          인증한 번호 <strong style={{ color: 'var(--dark)' }}>{formatPhone(guest?.phone)}</strong>
        </span>
        {/* 공용 PC 에서 보고 난 뒤 닫는 길. 탭을 닫아도 지워지지만, 닫지 않는 사람이 있다. */}
        <button
          type="button"
          onClick={() => guestSession.clear()}
          style={{ textDecoration: 'underline', textUnderlineOffset: 3, color: 'inherit' }}
        >
          조회 끝내기
        </button>
      </p>

      {error && (
        <Notice tone="error" title="주문을 불러오지 못했습니다">
          {error instanceof ApiError ? error.message : '잠시 후 다시 시도해 주세요.'}
        </Notice>
      )}

      {!error && orders.length === 0 ? (
        <div className={styles.empty}>
          <p>이 번호로 한 비회원 주문이 없습니다.</p>
          <p className={styles.emptyReason}>
            회원으로 주문하셨다면 로그인 후 마이페이지에서 확인해 주세요.
          </p>
          <Link className={styles.emptyLink} href="/shop">
            상품 보러 가기
          </Link>
        </div>
      ) : (
        <ul style={{ display: 'grid', gap: 12 }}>
          {orders.map((order) => (
            <li key={order.orderNo}>
              <Link
                href={`/guest/orders/${order.orderNo}`}
                className={styles.form}
                style={{ display: 'block' }}
              >
                <div className={styles.orderHead}>
                  <span className={styles.orderNo}>{order.orderNo}</span>
                  <span className={styles.statusBadge}>{order.statusLabel}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--gray)' }}>
                    {formatDateTime(order.orderedAt)}
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginTop: 10,
                    fontSize: 14,
                  }}
                >
                  <span>{order.orderName}</span>
                  <strong>{formatKrw(order.totalAmount)}</strong>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
