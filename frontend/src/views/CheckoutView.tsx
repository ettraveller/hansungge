'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { Notice } from '@/components/auth/Notice';
import {
  DeliveryAddressSection,
  EMPTY_ADDRESS,
  toAddressForm,
  type AddressForm,
} from '@/components/checkout/DeliveryAddressSection';
import { DeliveryMemoSelect } from '@/components/checkout/DeliveryMemoSelect';
import { RefundPolicyConsent } from '@/components/checkout/RefundPolicyConsent';
import { useCart, useGuestCart } from '@/hooks/useCart';
import { policyKeys, useRefundPolicy } from '@/hooks/usePolicy';
import { useAddresses, useCreateAddress } from '@/hooks/useAddresses';
import {
  useCreateGuestOrder,
  useCreateOrder,
  useDirectPreview,
  usePaymentConfig,
} from '@/hooks/useOrder';
import { useUserSession } from '@/hooks/useUserSession';
import { useGuestSession } from '@/stores/guestSession';
import { useGuestCartStore } from '@/stores/useGuestCartStore';
import { clearDirectDraft, readDirectDraft, type DirectOrderDraft } from '@/api/order';
import { ApiError } from '@/types/api';
import type { PaymentMethod } from '@/types/order';
import { Reveal } from '@/components/ui/Reveal';
import { formatKrw, formatPhone, formatPhoneInput } from '@/utils/format';
import styles from '@/views/CheckoutView.module.css';

/** 등장 지연을 쌓는 줄 수. 이 뒤로는 같은 지연을 쓴다 (CartView 와 같은 이유). */
const STAGGER_MAX = 5;

/** 비회원 동의 줄 — 체크박스와 글자를 한 줄에 세운다. */
const CONSENT_ROW = { display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8 } as const;


/**
 * 주문서 작성 — 배송지를 받고 주문을 만든다.
 *
 * <h2>금액을 보내지 않는다</h2>
 * 화면이 보여주는 합계는 <b>안내용</b>이다. 실제 금액은 주문을 만드는 순간 서버가
 * 장바구니를 다시 읽고 그 시점 시세로 계산한다 (원칙 P1). 그래서 화면 합계와 결제 금액이
 * 다를 수 있고, 다음 화면에서 확정 금액을 다시 보여준다.
 *
 * <h2>여기서 결제하지 않는다</h2>
 * 주문서를 먼저 만들고 결제는 다음 단계다. 한 화면에서 둘을 같이 하면, 결제창에서
 * 취소한 고객의 주문이 아예 남지 않아 "무엇을 사려 했는지"가 사라진다.
 */
export function CheckoutView() {
  const router = useRouter();
  const { user, isAuthenticated } = useUserSession();
  /**
   * 비회원 주문인가 — 로그인하지 않았고 휴대폰 인증을 마쳤다 ({@code OrdererGate} 가
   * 둘 중 하나가 아니면 이 화면을 그리지 않는다).
   *
   * <p>비회원은 세 가지가 다르다. 품목이 브라우저의 장바구니(쿠키)에서 오고, 주문자
   * 이름을 직접 적고, 약관·개인정보 동의를 이 자리에서 받는다. 나머지 — 배송지·결제수단·
   * 환불규정 동의·금액 — 는 회원과 같은 것을 쓴다.
   */
  const guest = useGuestSession();
  const isGuest = !isAuthenticated && guest != null;

  /**
   * 바로 구매 모드 — 상세의 「바로 구매」가 sessionStorage 에 남긴 품목.
   *
   * <p>undefined 는 "아직 안 읽었다"다. sessionStorage 는 서버 렌더링에 없으므로
   * 마운트 뒤에 읽는다 — 첫 렌더에서 읽으면 서버와 클라이언트가 다른 화면을 그려
   * 하이드레이션이 어긋난다.
   */
  const [direct, setDirect] = useState<DirectOrderDraft | null | undefined>(undefined);
  useEffect(() => {
    const wantsDirect = new URLSearchParams(window.location.search).get('direct') === '1';
    setDirect(wantsDirect ? readDirectDraft() : null);
  }, []);

  const cartQuery = useCart();
  const guestCartQuery = useGuestCart();
  const guestCartReady = useGuestCartStore((s) => s.ready);
  const guestLines = useGuestCartStore((s) => s.lines);
  const removeOrderedFromGuestCart = useGuestCartStore((s) => s.removeOrdered);
  const preview = useDirectPreview(direct ?? null);
  // 세 흐름(회원 장바구니·비회원 장바구니·바로 구매)이 같은 모양(CartResponse)이라
  // 이 아래 코드는 어느 쪽인지 모른 채 그린다.
  //
  // 비회원 장바구니는 줄이 있을 때만 읽는다 — 그 조회는 앞의 응답을 붙들고 있어서
  // (keepPreviousData) 줄을 다 지운 뒤에도 옛 목록이 남는다.
  const guestCart = guestLines.length > 0 ? guestCartQuery.data : undefined;
  const cart = direct ? preview.data : isGuest ? guestCart : cartQuery.data;
  const isLoading =
    direct === undefined ||
    (direct
      ? preview.isLoading
      : isGuest
        ? !guestCartReady || (guestLines.length > 0 && guestCartQuery.isLoading)
        : cartQuery.isLoading);

  const createOrder = useCreateOrder();
  const createGuestOrder = useCreateGuestOrder();
  const placing = createOrder.isPending || createGuestOrder.isPending;
  const placeError = createOrder.error ?? createGuestOrder.error;
  const createAddress = useCreateAddress();
  const queryClient = useQueryClient();
  const refundPolicy = useRefundPolicy();
  // 비회원에게는 주소록이 없다. 부르면 401 이 오고, 그 401 이 로그인 갱신을 깨운다.
  const { data: addresses, isLoading: addressesLoading } = useAddresses(!isGuest);

  // 비회원 주문자. 휴대폰은 인증한 번호라 고칠 수 없다 — 서버도 토큰의 번호를 쓴다.
  const [ordererName, setOrdererName] = useState('');
  const [ordererEmail, setOrdererEmail] = useState('');
  const [termsConsent, setTermsConsent] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const emailOk = ordererEmail.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ordererEmail.trim());
  const paymentConfig = usePaymentConfig();

  // 직접 입력 중일 때의 값. 저장해 둔 것을 고른 동안에는 쓰이지 않는다.
  const [form, setForm] = useState<AddressForm>(EMPTY_ADDRESS);
  // null = 아직 아무것도 고르지 않았다 → 기본 배송지를 쓴다.
  const [choice, setChoice] = useState<number | 'new' | null>(null);
  const [saveForNext, setSaveForNext] = useState(true);
  /**
   * 환불규정(청약철회 제한) 동의 — "어느 판에 동의했는가" 로 든다.
   *
   * <p>불리언으로 들면 읽는 사이 규정이 개정됐을 때 "옛 판을 읽고 새 판에 동의한"
   * 상태가 남는다. 판 번호로 들면 새 판이 오는 순간 저절로 무효가 된다. 기본값은
   * 비동의이고, 전문을 끝까지 스크롤해야 켤 수 있다 ({@link RefundPolicyConsent}).
   */
  const [agreedPolicyId, setAgreedPolicyId] = useState<number | null>(null);
  const [orderMemo, setOrderMemo] = useState('');

  /**
   * 고른 결제수단. null = 아직 고르지 않았다 → 고를 수 있는 쪽으로 떨어진다.
   *
   * <p>상태를 effect 로 맞추지 않는다. 장바구니가 다시 불려올 때마다 덮어쓰면,
   * 무통장을 고른 사람이 카드로 되돌아간다 — 결제 직전 화면에서 그것은 알아차리기
   * 어려운 종류의 오류다. 고르지 않았을 때만 기본값으로 읽는다.
   */
  const [methodChoice, setMethodChoice] = useState<PaymentMethod | null>(null);
  const [depositorName, setDepositorName] = useState('');

  // 회원 정보를 기본값으로 넣어 둔다. 대부분 자기 이름·번호로 받는다.
  const [prefilled, setPrefilled] = useState(false);
  if (!prefilled && user) {
    setPrefilled(true);
    setForm((prev) => ({
      ...prev,
      receiverName: user.name ?? '',
      // formatPhone 을 쓰면 안 된다 — 번호가 없는 회원(본인인증 전 소셜 가입)에게
      // "-" 한 글자가 적힌 칸이 나온다. 입력칸용은 빈 문자열을 돌려준다.
      receiverPhone: formatPhoneInput(user.phone),
    }));
  }

  /**
   * 지금 어느 주소로 보내는가.
   *
   * <p>상태를 맞추지 않고 <b>계산한다.</b> 목록이 다시 불려올 때마다 effect 로 덮어쓰면,
   * 주소를 바꾼 줄 알았던 사람이 기본 배송지로 받게 된다 — 결제 직전 화면에서 그것은
   * 되돌릴 수 없는 종류의 오류다.
   */
  const addressList = addresses ?? [];
  const chosen =
    choice === null
      ? (addressList[0] ?? null)
      : choice === 'new'
        ? null
        : (addressList.find((a) => a.id === choice) ?? null);
  const address: AddressForm = chosen ? toAddressForm(chosen) : form;

  const orderableItems = cart?.items.filter((item) => item.orderable) ?? [];
  // 수량 합. 장바구니의 totalQuantity 를 쓰지 않는다 — 그 값은 지금 주문할 수 없는
  // 줄까지 세므로, 아래 목록에 보이지 않는 개수가 요약에 섞인다.
  const orderQuantity = orderableItems.reduce((sum, item) => sum + item.quantity, 0);

  const withdrawalConsent =
    refundPolicy.data != null && agreedPolicyId === refundPolicy.data.id;

  /**
   * 카드로 결제할 수 있는 장바구니인가. <b>서버가 판정한 값을 그대로 쓴다.</b>
   *
   * <p>순금·순은·골드바·24K·시세 연동 상품은 카드사가 온라인 거래를 제한해 PG 심사를
   * 통과하지 못한다(2026-11-03 토스 회신). 화면에서 금종을 보고 다시 따지면 두 판정이
   * 갈라지고, 갈라진 쪽이 화면이면 고객은 되지도 않는 버튼을 누르게 된다.
   *
   * <p>장바구니를 아직 못 받았으면 카드 불가로 둔다 — 모르는 것을 허용 쪽으로
   * 기울이지 않는다.
   */
  const cardPayable = cart?.cardPayable === true;
  // 계좌가 설정되지 않았으면 무통장을 내걸 수 없다. 눌러야만 실패를 아는 칸을 만들지 않는다.
  const bankAccount = paymentConfig.data?.bankAccount ?? null;
  const paymentMethod: PaymentMethod =
    methodChoice ?? (cardPayable ? 'EASY_PAY' : 'BANK_TRANSFER');
  const isBankTransfer = paymentMethod === 'BANK_TRANSFER';

  const canSubmit =
    orderableItems.length > 0 &&
    address.receiverName.trim() !== '' &&
    address.receiverPhone.trim() !== '' &&
    address.zipcode.trim() !== '' &&
    address.address1.trim() !== '' &&
    withdrawalConsent &&
    (!isBankTransfer || (bankAccount != null && depositorName.trim() !== '')) &&
    (!isGuest || (ordererName.trim() !== '' && emailOk && termsConsent && privacyConsent)) &&
    !placing;

  if (isLoading) {
    return <p className={styles.loading}>불러오는 중…</p>;
  }

  if (orderableItems.length === 0) {
    // 왜 안 되는지를 말한다. 서버는 품목마다 사유를 준다(재고 부족·판매 중지 등).
    // 전에는 사유를 버리고 「주문할 수 있는 상품이 없습니다」만 띄워서, 수량을 많이
    // 고른 손님이 무엇을 고쳐야 하는지 알 수 없었다 (2026-11-23 QA-036).
    const blocked = cart?.items.find((item) => !item.orderable);
    return (
      <div className={styles.empty}>
        <p>주문할 수 있는 상품이 없습니다.</p>
        {blocked?.unavailableReason && (
          <p className={styles.emptyReason}>
            {blocked.productName} — {blocked.unavailableReason}
          </p>
        )}
        <Link
          className={styles.emptyLink}
          href={direct ? `/shop/product/${direct.productId}` : '/cart'}
        >
          {direct ? '상품으로 돌아가기' : '장바구니로 돌아가기'}
        </Link>
      </div>
    );
  }

  const submit = () => {
    if (!canSubmit || !refundPolicy.data) return;

    /** 규정이 읽는 사이 개정됐으면 새 판을 받아온다 — 동의 구역이 스스로 되돌린다. */
    const onPolicyChanged = (error: unknown) => {
      if (error instanceof ApiError && error.code === 'REFUND_POLICY_CHANGED') {
        void queryClient.invalidateQueries({ queryKey: policyKeys.refund() });
      }
    };

    if (isGuest) {
      createGuestOrder.mutate(
        {
          ordererName: ordererName.trim(),
          ordererEmail: ordererEmail.trim() || undefined,
          // 무엇을 사는지만 보낸다. 금액은 서버가 그 시점 시세로 매긴다 (원칙 P1).
          items: orderableItems.map((item) => ({
            productId: item.productId,
            optionId: item.optionId ?? null,
            quantity: item.quantity,
          })),
          termsConsent,
          privacyConsent,
          order: {
            refundPolicyId: refundPolicy.data.id,
            receiverName: address.receiverName.trim(),
            receiverPhone: address.receiverPhone.trim(),
            zipcode: address.zipcode.trim(),
            address1: address.address1.trim(),
            address2: address.address2.trim() || undefined,
            orderMemo: orderMemo.trim() || undefined,
            withdrawalConsent,
            paymentMethod,
            depositorName: isBankTransfer ? depositorName.trim() : undefined,
          },
        },
        {
          onSuccess: (order) => {
            clearDirectDraft();
            if (isBankTransfer) {
              // 무통장은 주문이 곧 끝이다 (입금만 남았다). 주문한 줄을 장바구니에서 뺀다.
              // 카드는 결제가 끝난 뒤에 뺀다 — 결제창에서 그만두고 돌아왔을 때 담아 둔
              // 것이 그대로 있어야 한다 (PaymentSuccessView).
              removeOrderedFromGuestCart(order.items);
            }
            router.push(
              isBankTransfer
                ? `/guest/orders/${order.orderNo}?placed=1`
                : `/checkout/${order.orderNo}`,
            );
          },
          onError: onPolicyChanged,
        },
      );
      return;
    }

    createOrder.mutate(
      {
        directItem: direct ?? undefined,
        refundPolicyId: refundPolicy.data.id,
        receiverName: address.receiverName.trim(),
        receiverPhone: address.receiverPhone.trim(),
        zipcode: address.zipcode.trim(),
        address1: address.address1.trim(),
        address2: address.address2.trim() || undefined,
        orderMemo: orderMemo.trim() || undefined,
        withdrawalConsent,
        paymentMethod,
        depositorName: isBankTransfer ? depositorName.trim() : undefined,
      },
      {
        onSuccess: (order) => {
          // 주소 저장은 주문이 된 뒤에 곁들인다. 기다리지 않는다 —
          // 주소록에 못 넣었다고 주문을 막으면 본말이 뒤집힌다.
          if (saveForNext && !chosen) {
            // (비회원은 이 길로 오지 않는다 — 위에서 따로 주문한다.)
            createAddress.mutate({
              receiverName: address.receiverName.trim(),
              receiverPhone: address.receiverPhone.trim(),
              zipcode: address.zipcode.trim(),
              address1: address.address1.trim(),
              address2: address.address2.trim() || undefined,
              setDefault: false,
            });
          }
          // 무통장은 결제창이 없다. 주문 상세로 보낸다 — 거기에 계좌 안내가 있고,
          // 고객은 입금하러 갔다가 계좌번호를 다시 보러 돌아온다. 전용 완료 화면을
          // 따로 만들면 같은 안내가 두 곳에 생기고, 돌아올 길은 결국 주문 상세다.
          // 주문이 됐으니 바로 구매 품목은 소진됐다. 남겨 두면 다음에 ?direct=1 로
          // 들어온 화면이 옛 품목을 그린다.
          clearDirectDraft();
          router.push(
            isBankTransfer
              ? `/mypage/orders/${order.orderNo}?placed=1`
              : `/checkout/${order.orderNo}`,
          );
        },
        // 읽는 사이 규정이 개정됐다. 새 판을 받아오면 동의 구역이 스스로
        // 읽음·체크를 되돌린다 — 옛 판을 읽고 새 판에 동의할 수는 없다.
        onError: onPolicyChanged,
      },
    );
  };

  return (
    <form
      onSubmit={(e) => {
        // 여기로 오는 경로는 없어야 한다 (버튼이 type="button" 이다).
        // 혹시 브라우저가 암묵적으로 제출하더라도 주문이 만들어지지 않게 막는다.
        e.preventDefault();
      }}
      onKeyDown={(e) => {
        // 입력칸에서 Enter 를 눌러도 주문서가 만들어지지 않게 한다.
        //
        // 브라우저는 폼 안에서 Enter 를 누르면 제출 버튼을 누른 것으로 친다. 주소를
        // 고른 뒤 상세 주소로 커서가 옮겨 가는데, 거기서 Enter 를 치면 <b>배송지를
        // 입력하자마자 결제 화면으로 넘어간다.</b> 주문은 되돌리기 어려운 동작이라
        // 눌렀다는 뜻이 분명할 때만 만든다.
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
          e.preventDefault();
        }
      }}
    >
      <Steps backHref={direct ? `/shop/product/${direct.productId}` : '/cart'}
             backLabel={direct ? '상품' : '장바구니'} />

      <div className={styles.layout}>
        <div className={styles.main}>
          {placeError && (
            <div className={styles.noticeWrap}>
              <Notice tone="error" title="주문서를 만들지 못했습니다">
                {placeError instanceof ApiError
                  ? placeError.message
                  : '잠시 후 다시 시도해 주세요.'}
              </Notice>
            </div>
          )}

          {isGuest && (
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>주문하시는 분</h2>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="orderer-name">
                  이름
                </label>
                <input
                  id="orderer-name"
                  className={styles.input}
                  value={ordererName}
                  onChange={(e) => setOrdererName(e.target.value)}
                  maxLength={100}
                  autoComplete="name"
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="orderer-phone">
                  휴대폰번호
                </label>
                <input
                  id="orderer-phone"
                  className={styles.input}
                  value={formatPhone(guest?.phone)}
                  readOnly
                  aria-describedby="orderer-phone-hint"
                />
                <span id="orderer-phone-hint" className={styles.hint}>
                  인증하신 번호입니다. 주문을 조회할 때 이 번호로 다시 인증합니다.
                </span>
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="orderer-email">
                  이메일 (선택)
                </label>
                <input
                  id="orderer-email"
                  className={styles.input}
                  type="email"
                  value={ordererEmail}
                  onChange={(e) => setOrdererEmail(e.target.value)}
                  maxLength={255}
                  autoComplete="email"
                  aria-invalid={!emailOk}
                />
                {!emailOk && <span className={styles.hint}>이메일 주소를 확인해 주세요.</span>}
              </div>
            </section>
          )}

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>배송지</h2>
            <DeliveryAddressSection
              list={addressList}
              isLoading={addressesLoading}
              chosen={chosen}
              form={form}
              onForm={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
              onChoose={(next) => {
                setChoice(next);
                // 새로 입력하러 갈 때만 '다음에도 사용' 을 켠다. 저장해 둔 것을
                // 고른 경우에는 이미 주소록에 있으므로 물을 필요가 없다.
                setSaveForNext(next === 'new');
              }}
              saveForNext={saveForNext}
              onSaveForNextChange={setSaveForNext}
              canSave={!isGuest}
            />

            <div className={styles.memo}>
              <DeliveryMemoSelect value={orderMemo} onChange={setOrderMemo} />
            </div>
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>
              주문 상품 <span className={styles.titleCount}>{orderableItems.length}건</span>
            </h2>
            <ul className={styles.items}>
              {/* 줄이 하나씩 차례로 들어온다. li 그대로라 .item + .item 테두리
                  규칙이 그대로 걸린다. 지연은 다섯 줄까지만 쌓는다. */}
              {orderableItems.map((item, index) => (
                <Reveal
                  as="li"
                  // 비회원 장바구니의 줄은 저장된 줄이 아니라 id 가 없다.
                  key={item.id ?? `${item.productId}-${item.optionId}`}
                  className={styles.item}
                  rise="sm"
                  delay={Math.min(index, STAGGER_MAX) * 60}
                >
                  <div className={styles.itemName}>
                    {item.productName}
                    {item.optionName && <span className={styles.itemOption}> · {item.optionName}</span>}
                  </div>
                  <div className={styles.itemMeta}>
                    <span>
                      {item.quantity}개
                      {/* 「개당」은 2개 이상일 때만 뜻이 있다 — 1개면 줄 합계와 같은 값이다 */}
                      {item.quantity > 1 && item.unitPrice != null && ` · 개당 ${formatKrw(item.unitPrice)}`}
                    </span>
                    <strong>{formatKrw(item.lineAmount)}</strong>
                  </div>
                </Reveal>
              ))}
            </ul>
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>결제수단</h2>

            {/* 왜 하나뿐인지를 먼저 적는다. 고를 것이 없는 화면에서 이유가 없으면
                「카드가 안 뜬다」가 고장으로 읽히고, 그대로 문의가 된다. */}
            {!cardPayable && (
              <p className={styles.methodWhy}>
                순금·순은·골드바와 시세에 연동되는 상품은 카드사의 온라인 거래 제한으로
                카드·간편결제를 이용할 수 없습니다. 무통장입금으로 주문해 주세요.
              </p>
            )}

            <div className={styles.methods} role="radiogroup" aria-label="결제수단">
              {cardPayable && (
                <label className={styles.method}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={!isBankTransfer}
                    onChange={() => setMethodChoice('EASY_PAY')}
                  />
                  <span className={styles.methodName}>간편결제</span>
                  {/* 결제창에 실제로 뜨는 것만 적는다. 휴대폰(소액)결제는 신청하지
                      않았다 (2026-11-05 토스페이먼츠 회신). 여기 적어 두면 결제창에
                      없는 수단을 찾다가 고장으로 읽는다. */}
                  <span className={styles.methodNote}>카드 · 계좌이체</span>
                </label>
              )}

              <label className={styles.method}>
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={isBankTransfer}
                  disabled={bankAccount == null}
                  onChange={() => {
                    setMethodChoice('BANK_TRANSFER');
                    // 대부분 자기 이름으로 부친다. 틀리면 고치면 된다.
                    if (depositorName === '') setDepositorName(user?.name ?? ordererName.trim());
                  }}
                />
                <span className={styles.methodName}>무통장입금</span>
                <span className={styles.methodNote}>
                  {bankAccount == null ? '지금은 이용할 수 없습니다' : '계좌로 직접 입금'}
                </span>
              </label>
            </div>

            {isBankTransfer && bankAccount && (
              <div className={styles.deposit}>
                <dl className={styles.depositAccount}>
                  <div>
                    <dt>입금 계좌</dt>
                    <dd>
                      {bankAccount.bank} {bankAccount.number}
                    </dd>
                  </div>
                  <div>
                    <dt>예금주</dt>
                    <dd>{bankAccount.holder}</dd>
                  </div>
                </dl>

                <div className={styles.field}>
                  <label className={styles.label} htmlFor="depositor-name">
                    입금자명
                  </label>
                  <input
                    id="depositor-name"
                    className={styles.input}
                    value={depositorName}
                    onChange={(e) => setDepositorName(e.target.value)}
                    maxLength={60}
                    placeholder="통장에 찍히는 이름"
                    aria-describedby="depositor-hint"
                  />
                  {/* 이 안내가 이 칸의 존재 이유다 — 다른 이름으로 부치는 사람이
                      적지 않고, 그때 입금 확인이 사람 손으로 넘어간다. */}
                  <span id="depositor-hint" className={styles.hint}>
                    주문자와 다른 이름으로 입금하실 경우 그 이름을 적어 주세요.
                  </span>
                </div>

                {/* 기한이 지나면 서버가 주문을 접는다 (OrderRepository.findStale —
                    무통장은 deposit_due_at 을 본다). 전에는 「지나도 사라지지 않는다」고
                    보고 취소를 적지 않았는데, 실제로는 접히고 있었다. 접히는 것을
                    알리지 않으면 기한 뒤에 부친 돈이 갈 곳을 잃는다. 이용안내와 같은
                    말이어야 한다 (2026-11-23 QA-061). */}
                <p className={styles.depositNote}>
                  주문 후 {paymentConfig.data?.depositDueHours ?? 3}시간 이내에 입금해 주세요.
                  금 시세가 계속 움직이므로, 기한까지 입금이 확인되지 않으면 주문은 자동으로
                  취소됩니다. 입금이 확인되면 상품 준비를 시작합니다.
                </p>
              </div>
            )}
          </section>

          {/* 안내만으로는 청약철회 제한이 성립하지 않는다. 전자상거래법 제17조 제2항
              단서가 "소비자가 쉽게 알 수 있는 곳에 명기" 를 요구하고, 분쟁에서는
              "이 주문에서 어느 내용에 동의했다" 를 보여야 한다. 그래서 결제 직전에
              규정 전문을 끝까지 읽게 하고, 동의한 판 번호까지 주문에 남긴다. */}
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>교환·반품·환불 규정</h2>
            <p className={styles.consentBody}>
              금·은 현물은 <strong>국제 시세에 따라 값이 계속 바뀌는 상품</strong>이라
              <strong> 단순 변심에 의한 청약철회가 제한</strong>됩니다. 아래 규정을 끝까지
              읽으신 뒤 동의해 주세요.
            </p>

            <RefundPolicyConsent
              policy={refundPolicy.data}
              isLoading={refundPolicy.isLoading}
              checked={withdrawalConsent}
              onChange={(checked) =>
                setAgreedPolicyId(checked && refundPolicy.data ? refundPolicy.data.id : null)
              }
            />
          </section>

          {/* 회원은 가입할 때 동의했다. 비회원은 이 주문에서 처음 정보를 주므로
              여기서 받는다. 동의한 시각이 주문에 남는다. */}
          {isGuest && (
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>비회원 주문 동의</h2>
              <label className={styles.saveRow} style={CONSENT_ROW}>
                <input
                  type="checkbox"
                  checked={termsConsent}
                  onChange={(e) => setTermsConsent(e.target.checked)}
                />
                <span>
                  <Link href="/terms" target="_blank" rel="noopener">
                    이용약관
                  </Link>
                  에 동의합니다. (필수)
                </span>
              </label>
              <label className={styles.saveRow} style={CONSENT_ROW}>
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                />
                <span>비회원 주문을 위한 개인정보 수집·이용에 동의합니다. (필수)</span>
              </label>
              <dl className={styles.addressBox} style={{ marginTop: 10 }}>
                <dt>수집 항목</dt>
                <dd>주문자 이름·휴대폰번호·이메일(선택), 받는 분 이름·연락처·주소</dd>
                <dt>이용 목적</dt>
                <dd>주문 접수와 결제, 배송, 주문 조회와 고객 상담</dd>
                <dt>보관 기간</dt>
                <dd>
                  전자상거래법에 따라 계약·청약철회와 대금 결제·재화 공급에 관한 기록은 5년간
                  보관한 뒤 파기합니다.
                </dd>
              </dl>
              <p className={styles.hint}>
                동의하지 않으실 수 있으며, 그 경우 비회원 주문을 이용하실 수 없습니다. 자세한
                내용은{' '}
                <Link href="/privacy" target="_blank" rel="noopener">
                  개인정보처리방침
                </Link>
                을 확인해 주세요.
              </p>
            </section>
          )}
        </div>

        <aside className={styles.summary} aria-label="결제 금액">
          <h2 className={styles.summaryTitle}>결제 금액</h2>

          <ul className={styles.rows}>
            <li>
              <span>주문 상품</span>
              <strong>
                {orderableItems.length}종 · {orderQuantity}개
              </strong>
            </li>
          </ul>

          {/* 배송비 줄이 돌아왔다. 전에는 이 화면에서 값을 알 방법이 없어 비워
              뒀는데(서버 설정값이라 장바구니 응답에 없었다), 이제 서버가 주문서와
              같은 계산을 지난 값을 내려보낸다. 「무료」를 글자로 박지 않는 이유는
              같다 — 받기로 한 날 설정만 바꿔서는 화면이 따라오지 않는다. */}
          <ul className={styles.rows}>
            <li>
              <span>배송비</span>
              <strong>
                {cart != null && cart.shippingFee > 0 ? formatKrw(cart.shippingFee) : '무료'}
              </strong>
            </li>
          </ul>
          <div className={styles.total}>
            <span>결제 예정 금액</span>
            <strong>{formatKrw(cart?.payableTotal)}</strong>
          </div>

          <p className={styles.disclaimer}>
            <strong>최종 금액은 주문서를 만드는 시각의 시세로 확정됩니다.</strong> 금이 시세 상품이라
            지금 보이는 금액과 다를 수 있고, 다음 화면에서 확정 금액을 다시 확인하신 뒤 결제하시게
            됩니다.
          </p>
        </aside>
      </div>

      {/* 화면 아래에 고정한다. 긴 주문서에서 "다음" 버튼을 찾으러 끝까지 내려가지
          않게 — 결제 직전 화면에서 그 스크롤이 이탈로 이어진다. */}
      <div className={styles.payBar}>
        <div className={styles.payBarInner}>
          <p className={styles.agree}>약관 및 주문 내용을 확인하였으며, 정보 제공 등에 동의합니다.</p>

          {/* 금액을 버튼 글자에서 꺼내 옆에 세운다. 버튼 안에 넣어 두면 금액이
              「누르는 곳」의 일부로 읽혀, 얼마를 내는지 확인하는 눈이 그 위를 그냥
              지나간다. 결제 직전에 가장 먼저 읽혀야 하는 숫자다. */}
          <div className={styles.payBarRight}>
            <p className={styles.payBarTotal}>
              <span>{isBankTransfer ? '입금 예정' : '결제 예정'}</span>
              <strong>{formatKrw(cart?.payableTotal)}</strong>
            </p>
            {/* type="submit" 이 아니다 — 폼의 암묵적 제출 경로를 아예 없앤다.
                Enter 든, 레이어가 닫히며 밑으로 떨어진 클릭이든, 이 버튼을 직접 누른
                것이 아니면 주문서가 만들어지지 않는다. 주문은 되돌리기 어렵다. */}
            <button type="button" className={styles.submit} disabled={!canSubmit} onClick={submit}>
              {/* "주문서 작성" 이 아니라 "결제하기" 다. 누르는 사람이 하려는 일은 결제이고,
                  주문서는 그 과정에서 서버가 만드는 것이라 굳이 이름 붙일 필요가 없다.

                  무통장은 「결제하기」가 아니다 — 눌러도 돈이 나가지 않고 결제창도 뜨지
                  않는다. 「결제하기」라고 적으면 누르고 나서 낸 줄 알고 기다린다. */}
              {isBankTransfer
                ? placing
                  ? '주문하는 중…'
                  : '주문하기'
                : placing
                  ? '결제 화면으로 넘어가는 중…'
                  : '결제하기'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

/**
 * 장바구니 → 주문/결제 → 주문완료. 지금 어디쯤인지 보여 준다.
 *
 * <p>번호를 붙여 가운데에 세운다. 오른쪽 구석의 작은 「장바구니 › 주문/결제 › 완료」
 * 는 글자 크기도 위치도 안내문과 같아서, 단계 표시로 읽히지 않고 그냥 지나간다.
 * 결제 직전 화면에서 "앞으로 한 단계 더 남았다"는 것은 이탈을 줄이는 정보다.
 *
 * <p>번호는 {@code ol} 이 이미 매기고 있으므로 동그라미 안의 숫자는 장식이다 —
 * 스크린리더에 두 번 읽히지 않게 가린다.
 */
/** 첫 단계는 온 길에 따라 다르다 — 장바구니에서 왔으면 장바구니, 바로 구매면 상품. */
function Steps({ backHref, backLabel }: { backHref: string; backLabel: string }) {
  const steps = [backLabel, '주문/결제', '주문완료'];
  return (
    <ol className={styles.steps} aria-label="주문 단계">
      {steps.map((label, index) => {
        const current = index === 1;
        return (
          <li
            key={label}
            className={current ? `${styles.step} ${styles.stepOn}` : styles.step}
            aria-current={current ? 'step' : undefined}
          >
            <span className={styles.stepNo} aria-hidden="true">
              {index + 1}
            </span>
            {/* 지나온 단계만 돌아갈 수 있다. 아직 안 만든 주문의 완료 화면은 주소가 없다 */}
            {index === 0 ? <Link href={backHref}>{label}</Link> : label}
          </li>
        );
      })}
    </ol>
  );
}
