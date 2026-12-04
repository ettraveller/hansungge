import type { Metadata } from 'next';
import { Suspense } from 'react';

import { OrdererGate } from '@/components/auth/OrdererGate';
import { PageHead } from '@/components/ui/PageHead';
import { OrderDetailView } from '@/views/OrderDetailView';

export const metadata: Metadata = {
  title: '비회원 주문 상세',
  robots: { index: false, follow: false },
};

/** 비회원 주문 상세. 화면은 회원의 주문 상세와 같은 것을 쓴다. */
export default async function GuestOrderDetailPage({
  params,
}: {
  params: Promise<{ orderNo: string }>;
}) {
  const { orderNo } = await params;
  return (
    <div className="wrap">
      <PageHead title="주문 상세" />
      {/* useSearchParams(placed=1 — 무통장 주문 직후)를 쓰므로 Suspense 로 감싼다. */}
      <Suspense fallback={null}>
        <OrdererGate mode="lookup">
          <OrderDetailView orderNo={decodeURIComponent(orderNo)} />
        </OrdererGate>
      </Suspense>
    </div>
  );
}
