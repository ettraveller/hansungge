import type { Metadata } from 'next';

import { OrdererGate } from '@/components/auth/OrdererGate';
import { PageHead } from '@/components/ui/PageHead';
import { GuestOrdersView } from '@/views/GuestOrdersView';

export const metadata: Metadata = {
  title: '비회원 주문조회',
  robots: { index: false, follow: false },
};

/**
 * 비회원 주문조회 (`/guest/orders`).
 *
 * 주문할 때 인증한 휴대폰번호로 다시 인증하면 그 번호의 비회원 주문이 열린다.
 * 주문번호는 묻지 않는다 — 잊어버려도 찾을 수 있어야 한다.
 */
export default function GuestOrdersPage() {
  return (
    <div className="wrap">
      <PageHead title="비회원 주문조회" lead="주문하실 때 인증한 휴대폰번호로 조회합니다." />
      <OrdererGate mode="lookup">
        <GuestOrdersView />
      </OrdererGate>
    </div>
  );
}
