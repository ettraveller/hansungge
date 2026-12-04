'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { Notice } from '@/components/auth/Notice';
import {
  useCart,
  useChangeCartQuantity,
  useClearCart,
  useGuestCart,
  useRemoveCartItem,
} from '@/hooks/useCart';
import { GUEST_CART_MAX_QUANTITY, useGuestCartStore } from '@/stores/useGuestCartStore';
import { useUserSession } from '@/hooks/useUserSession';
import { formatGram, formatKrw } from '@/utils/format';
import { mediaUrl } from '@/utils/media';
import { METAL_LABEL } from '@/types/price';
import { ApiError } from '@/types/api';
import type { Cart, CartItem } from '@/types/cart';
import { Reveal } from '@/components/ui/Reveal';
import styles from './CartView.module.css';

/**
 * 등장 지연을 쌓는 줄 수. 이 뒤로는 같은 지연을 쓴다.
 *
 * <p>끝까지 쌓으면 장바구니가 긴 사람일수록 아래쪽 줄이 한참 뒤에 도착한다 —
 * 기다리게 하려고 넣는 움직임이 아니다.
 */
const STAGGER_MAX = 5;

/**
 * 장바구니 (개발계획 §13.6).
 *
 * <p>이 화면은 <b>금액을 하나도 계산하지 않는다.</b> 단가·줄 합계·차액·총합이 전부 서버가
 * 내려준 값이다. 수량을 바꾸면 서버가 다시 계산한 장바구니 전체를 돌려주고, 화면은 그것을
 * 그대로 그린다 (원칙 P1).
 *
 * <p>담은 뒤 시세가 바뀌었거나 재고가 빠진 줄은 서버가 표시해 준다. 그런 줄은 합계에서
 * 빠져 있으므로, 화면 합계와 실제 결제 금액이 어긋나지 않는다.
 *
 * <h2>비회원도 본다 (2026-12-03)</h2>
 * 전에는 로그인하지 않으면 로그인 화면으로 보냈다. 지금은 쿠키에 담아 둔 줄을 서버에
 * 보내 같은 모양으로 그린다({@link useGuestCart}). 금액은 그때도 서버가 낸다. 주문은
 * 여전히 로그인이 필요해서, 「주문하기」가 로그인으로 간다 — 로그인하면 담아 둔 것이
 * 회원 장바구니로 옮겨진다.
 */
export function CartView() {
  const { restored, isAuthenticated } = useUserSession();
  const guestReady = useGuestCartStore((s) => s.ready);

  if (!restored) return <p className={styles.loading}>확인 중…</p>;
  if (isAuthenticated) return <MemberCart />;
  if (!guestReady) return <p className={styles.loading}>확인 중…</p>;
  return <GuestCart />;
}

function MemberCart() {
  const { data: cart, isLoading, error } = useCart();
  return (
    <CartFrame cart={cart} isLoading={isLoading} error={error}>
      {(items) => (
        <>
          {items.map((item, index) => (
            <CartRow key={item.id} item={item} index={index} />
          ))}
          <ClearButton />
        </>
      )}
    </CartFrame>
  );
}

/** 쿠키의 줄과 서버가 돌려준 줄이 같은가 — 순서까지 본다. */
function sameLines(
  a: { productId: number; optionId: number | null; quantity: number }[],
  b: { productId: number; optionId: number | null; quantity: number }[],
) {
  return (
    a.length === b.length &&
    a.every(
      (line, i) =>
        line.productId === b[i].productId &&
        line.optionId === b[i].optionId &&
        line.quantity === b[i].quantity,
    )
  );
}

function GuestCart() {
  const lines = useGuestCartStore((s) => s.lines);
  const replace = useGuestCartStore((s) => s.replace);
  const clear = useGuestCartStore((s) => s.clear);
  const { data, isLoading, error, isPlaceholderData } = useGuestCart();

  // 줄이 없으면 물을 것도 없다. 앞서 받아 둔 응답이 남아 있어도 빈 장바구니로 그린다.
  const cart = lines.length === 0 ? undefined : data;

  /*
   * 서버가 돌려준 줄로 쿠키를 다시 적는다.
   *
   * 사라졌거나 내려간 상품은 응답에서 빠져 있고, 옵션을 비워 담은 줄은 실제 옵션으로
   * 채워져 있으며, 상품별 상한을 넘긴 수량은 줄어 있다. 쿠키를 그대로 두면 머리띠의
   * 개수와 이 화면의 줄 수가 어긋난다. 앞 응답을 잠깐 빌려 그리는 동안(placeholder)은
   * 지금 줄의 답이 아니므로 건드리지 않는다.
   */
  useEffect(() => {
    if (!data || isPlaceholderData || lines.length === 0) return;
    const fromServer = data.items.map((item) => ({
      productId: item.productId,
      optionId: item.optionId,
      quantity: item.quantity,
    }));
    if (!sameLines(lines, fromServer)) replace(fromServer);
  }, [data, isPlaceholderData, lines, replace]);

  return (
    <CartFrame cart={cart} isLoading={lines.length > 0 && isLoading} error={error} guest>
      {(items) => (
        <>
          {items.map((item, index) => (
            <GuestCartRow
              key={`${item.productId}-${item.optionId}`}
              item={item}
              index={index}
              busy={isPlaceholderData}
            />
          ))}
          <div className={styles.clearWrap}>
            <button type="button" className={styles.clear} onClick={clear}>
              장바구니 비우기
            </button>
          </div>
        </>
      )}
    </CartFrame>
  );
}

function CartFrame({
  cart,
  isLoading,
  error,
  guest = false,
  children,
}: {
  cart: Cart | undefined;
  isLoading: boolean;
  error: unknown;
  guest?: boolean;
  children: (items: CartItem[]) => React.ReactNode;
}) {
  return (
    <div className="wrap">
      <header className={styles.head}>
        <h1 className={styles.title}>장바구니</h1>
        <p className={styles.lead}>
          금액은 지금 시세로 다시 계산한 값입니다. 주문 시점에 한 번 더 확인됩니다.
        </p>
      </header>

      {error != null && (
        <Notice tone="error" title="장바구니를 불러오지 못했습니다">
          {error instanceof ApiError ? error.message : '잠시 후 다시 시도해 주세요.'}
        </Notice>
      )}

      {isLoading ? (
        <p className={styles.loading}>불러오는 중…</p>
      ) : !cart || cart.itemCount === 0 ? (
        <EmptyCart guest={guest} />
      ) : (
        <>
          {cart.notice && (
            <div className={styles.noticeWrap}>
              <Notice tone={cart.unavailableCount > 0 ? 'warn' : 'info'}>{cart.notice}</Notice>
            </div>
          )}

          <div className={styles.layout}>
            <section className={styles.list} aria-label="담긴 상품">
              {children(cart.items)}
            </section>

            <Summary
              subtotal={cart.subtotal}
              shippingFee={cart.shippingFee}
              payableTotal={cart.payableTotal}
              orderable={cart.orderable}
              unavailableCount={cart.unavailableCount}
              totalQuantity={cart.totalQuantity}
              guest={guest}
            />
          </div>
        </>
      )}
    </div>
  );
}

function EmptyCart({ guest }: { guest: boolean }) {
  return (
    <div className={styles.empty}>
      <p className={styles.emptyText}>장바구니가 비어 있습니다.</p>
      <Link className={styles.emptyLink} href="/shop">
        상품 보러 가기
      </Link>
      {guest && (
        <p className={styles.guestHint}>
          회원이시면 <Link href="/login?next=%2Fcart">로그인</Link>해서 담아 두신 장바구니를 볼
          수 있습니다.
        </p>
      )}
    </div>
  );
}

/** 회원 장바구니 줄 — 수량·삭제가 서버로 간다. */
function CartRow({ item, index }: { item: CartItem; index: number }) {
  const changeQuantity = useChangeCartQuantity();
  const remove = useRemoveCartItem();
  const busy = changeQuantity.isPending || remove.isPending;
  // 회원 장바구니의 줄에는 늘 번호가 있다. 없는 줄(미리보기)은 이 컴포넌트로 오지 않는다.
  const itemId = item.id ?? 0;

  // 수량은 절대값으로 보낸다. 증감으로 보내면 요청이 중복 도착할 때 두 번 반영된다.
  const setQuantity = (next: number) => {
    if (next < 1 || next === item.quantity) return;
    changeQuantity.mutate(
      { itemId, quantity: next },
      {
        // 늘리다 거절당했으면(재고 부족·상품별 상한) 지금 수량이 끝이다.
        onError: () => {
          if (next > item.quantity) setCappedAt(item.quantity);
        },
      },
    );
  };

  /**
   * 더 늘릴 수 없다고 확인된 수량.
   *
   * <p>남은 재고는 공개 응답에 없다(영업 정보). 그래서 미리 막지는 못하고, 한 번
   * 거절당한 수량을 기억해 그 자리에서 + 를 잠근다. 전에는 「재고가 부족합니다」가
   * 뜬 뒤에도 + 가 계속 눌려 같은 거절이 반복됐다 (2026-11-23 QA-043). 수량을 줄이면
   * 다시 풀린다.
   */
  const [cappedAt, setCappedAt] = useState<number | null>(null);
  const capped = cappedAt != null && item.quantity >= cappedAt;

  const error = changeQuantity.error ?? remove.error;

  return (
    <CartRowView
      item={item}
      index={index}
      busy={busy}
      capped={capped}
      errorText={
        error ? (error instanceof ApiError ? error.message : '처리하지 못했습니다.') : null
      }
      onQuantity={setQuantity}
      onRemove={() => remove.mutate(itemId)}
    />
  );
}

/**
 * 비회원 장바구니 줄 — 수량·삭제가 쿠키만 바꾼다.
 *
 * <p>쿠키가 바뀌면 미리보기를 다시 물어 금액을 새로 받는다. 화면은 여기서도 금액을
 * 계산하지 않는다. 남은 재고를 모르므로 + 는 서버가 「재고 부족」이라고 답한 줄에서
 * 잠근다 — 그 줄은 수량을 줄이면 다시 주문할 수 있게 된다.
 */
function GuestCartRow({ item, index, busy }: { item: CartItem; index: number; busy: boolean }) {
  const setQuantity = useGuestCartStore((s) => s.setQuantity);
  const remove = useGuestCartStore((s) => s.remove);

  return (
    <CartRowView
      item={item}
      index={index}
      busy={busy}
      capped={item.stockShortage || item.quantity >= GUEST_CART_MAX_QUANTITY}
      errorText={null}
      onQuantity={(next) => {
        if (next < 1 || next === item.quantity) return;
        setQuantity(item.productId, item.optionId, next);
      }}
      onRemove={() => remove(item.productId, item.optionId)}
    />
  );
}

/** 장바구니 한 줄의 모양. 회원·비회원이 같은 것을 쓴다 — 누르면 일어나는 일만 다르다. */
function CartRowView({
  item,
  index,
  busy,
  capped,
  errorText,
  onQuantity,
  onRemove,
}: {
  item: CartItem;
  index: number;
  busy: boolean;
  capped: boolean;
  errorText: string | null;
  onQuantity: (next: number) => void;
  onRemove: () => void;
}) {
  const thumbUrl = mediaUrl(item.thumbnailKey);
  const setQuantity = onQuantity;

  return (
    // 줄이 하나씩 차례로 들어온다. 태그와 클래스는 그대로라 격자·테두리 규칙이
    // 그대로 걸린다. 지연은 다섯 줄까지만 쌓는다 — 장바구니가 길면 아래쪽이
    // 한참 뒤에 도착해 "느리게 뜨는 화면"이 된다.
    <Reveal
      as="article"
      rise="sm"
      delay={Math.min(index, STAGGER_MAX) * 60}
      className={item.orderable ? styles.row : styles.rowBlocked}
    >
      {/*
        상품 대표이미지. 장바구니는 "내가 뭘 담았더라"를 확인하는 자리라, 글만 있으면
        비슷한 이름의 상품을 구분하기 어렵다.

        사진이 없는 상품을 위해 금괴 그림은 남긴다 — 빈 네모를 두면 "사진이 안 뜬다"로
        읽히고, 칸을 아예 빼면 줄 높이가 달라져 목록이 들쭉날쭉해진다.
      */}
      <Link
        href={`/shop/product/${item.productId}`}
        className={styles.thumb}
        aria-hidden="true"
        tabIndex={-1}
      >
        {thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.photo} src={thumbUrl} alt="" loading="lazy" />
        ) : (
          <span className={styles.bar} />
        )}
      </Link>

      <div className={styles.info}>
        <Link href={`/shop/product/${item.productId}`} className={styles.name}>
          {item.productName}
        </Link>
        <p className={styles.meta}>
          {item.optionName}
          {item.metalType && ` · ${METAL_LABEL[item.metalType]}`}
          {item.weightG != null && ` · ${formatGram(item.weightG)}`}
        </p>

        {item.priceChanged && item.priceDelta != null && (
          <p className={item.priceDelta > 0 ? styles.deltaUp : styles.deltaDown}>
            담을 때보다 {formatKrw(Math.abs(item.priceDelta))}{' '}
            {item.priceDelta > 0 ? '올랐습니다' : '내렸습니다'}
            <span className={styles.deltaBase}>
              (담을 때 {formatKrw(item.priceAtAdd)})
            </span>
          </p>
        )}

        {!item.orderable && item.unavailableReason && (
          <p className={styles.blocked}>{item.unavailableReason}</p>
        )}
        {errorText && <p className={styles.blocked}>{errorText}</p>}
      </div>

      <div className={styles.qty}>
        <button
          type="button"
          aria-label="수량 줄이기"
          disabled={busy || item.quantity <= 1}
          onClick={() => setQuantity(item.quantity - 1)}
        >
          −
        </button>
        <span aria-live="polite">{item.quantity}</span>
        <button
          type="button"
          aria-label="수량 늘리기"
          disabled={busy || capped}
          onClick={() => setQuantity(item.quantity + 1)}
        >
          +
        </button>
      </div>

      <div className={styles.amount}>
        {item.lineAmount != null ? (
          <>
            <strong>{formatKrw(item.lineAmount)}</strong>
            {/*
              「개당」 줄은 2개 이상일 때만 뜻이 있다(1개면 합계와 같은 값이다).
              그런데 그때만 그리면 수량을 1 → 2 로 올릴 때 줄이 한 칸 자라 아래가 통째로
              밀린다 — 버튼을 연달아 누르면 화면이 위아래로 출렁인다.
              그래서 자리는 늘 잡아 두고 1개일 때는 보이지만 않게 한다.
            */}
            <span
              className={
                item.quantity > 1 && item.unitPrice != null
                  ? styles.unit
                  : `${styles.unit} ${styles.unitPlaceholder}`
              }
              aria-hidden={item.quantity <= 1 || item.unitPrice == null}
            >
              개당 {formatKrw(item.unitPrice ?? item.lineAmount)}
            </span>
          </>
        ) : (
          <strong className={styles.inquiry}>{item.priceText}</strong>
        )}
      </div>

      <button
        type="button"
        className={styles.remove}
        disabled={busy}
        aria-label={`${item.productName} 삭제`}
        onClick={onRemove}
      >
        ✕
      </button>
    </Reveal>
  );
}

function ClearButton() {
  const clear = useClearCart();
  return (
    <div className={styles.clearWrap}>
      <button
        type="button"
        className={styles.clear}
        disabled={clear.isPending}
        onClick={() => clear.mutate(undefined)}
      >
        {clear.isPending ? '비우는 중…' : '장바구니 비우기'}
      </button>
    </div>
  );
}

function Summary({
  subtotal,
  shippingFee,
  payableTotal,
  orderable,
  unavailableCount,
  totalQuantity,
  guest,
}: {
  subtotal?: number | null;
  shippingFee: number;
  payableTotal: number;
  orderable: boolean;
  unavailableCount: number;
  totalQuantity: number;
  guest: boolean;
}) {
  return (
    <aside className={styles.summary} aria-label="결제 요약">
      <h2 className={styles.summaryTitle}>결제 예정 금액</h2>

      <dl className={styles.summaryRows}>
        <div>
          <dt>상품 수량</dt>
          <dd>{totalQuantity}개</dd>
        </div>
        <div>
          <dt>상품 금액</dt>
          <dd>{formatKrw(subtotal)}</dd>
        </div>
        <div>
          <dt>배송비</dt>
          {/* 「무료」를 글자로 박지 않는다 — 서버가 계산한 값이 0 일 때만 무료라고 적는다.
              배송비를 받기로 한 날 설정만 바꾸면 이 줄이 저절로 따라온다. */}
          <dd>{shippingFee > 0 ? formatKrw(shippingFee) : '무료'}</dd>
        </div>
      </dl>

      <div className={styles.total}>
        <span>합계</span>
        <strong>{formatKrw(payableTotal)}</strong>
      </div>

      {unavailableCount > 0 && (
        <p className={styles.summaryNote}>
          주문할 수 없는 {unavailableCount}건은 합계에서 빠져 있습니다.
        </p>
      )}

      {/* 주문할 수 있는 줄이 하나도 없으면 다음 화면에서 되돌아오게 된다. 여기서 막는다. */}
      {orderable ? (
        // 비회원도 주문서로 간다. 거기서 로그인할지 비회원으로 주문할지 고른다.
        <Link className={styles.order} href="/checkout">
          주문하기
        </Link>
      ) : (
        <button type="button" className={styles.order} disabled>
          주문할 수 있는 상품이 없습니다
        </button>
      )}

      {guest && (
        <p className={styles.guestNote}>
          회원가입 없이 휴대폰 인증만으로 주문하실 수 있습니다.{' '}
          <Link href="/login?next=%2Fcart">로그인</Link>하시면 담아 두신 상품이 회원 장바구니로
          그대로 옮겨집니다.
        </p>
      )}

      <p className={styles.disclaimer}>
        표시 금액은 현재 고시 시세 기준이며, 최종 금액은 주문하시는 시각의 시세로 확정됩니다.
        {!orderable && ' 지금은 주문할 수 있는 상품이 없습니다.'}
      </p>
    </aside>
  );
}
