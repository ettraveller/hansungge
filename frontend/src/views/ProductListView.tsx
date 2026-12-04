import Link from 'next/link';
import type { Loaded } from '@/api/server';
import { PRODUCT_ORDERS, type ProductOrder } from '@/api/products';
import { CategoryIcon } from '@/components/category/categoryIcons';
import { ProductCard } from '@/components/product/ProductCard';
import { Reveal } from '@/components/ui/Reveal';
import { SectionHead } from '@/components/ui/SectionHead';
import type { PageResponse } from '@/types/api';
import type { Category, ProductSummary } from '@/types/product';
import { mediaUrl } from '@/utils/media';
import styles from './ProductListView.module.css';

/** 넓은 화면의 한 줄 카드 수 — {@code .prodGrid} 의 열 수와 같아야 한다. */
const CARDS_PER_ROW = 4;

interface Props {
  categories: Loaded<Category[]>;
  products: Loaded<PageResponse<ProductSummary>>;
  /** 현재 선택된 카테고리. 없으면 전체 */
  selectedCategoryId: number | null;
  /** 검색어. 검색으로 온 것이 아니면 null */
  keyword?: string | null;
  /** 손님이 고른 순서. 고르지 않았으면 추천순 */
  order?: ProductOrder;
}

/**
 * 상품 목록 (`/shop`).
 *
 * <p>위에서부터 — 분류의 <b>서브 배너</b>, <b>분류 아이콘 줄</b>, 2단 분류, 순서 고르기, 상품.
 * 배너와 아이콘은 관리자 「카테고리」에서 정한다.
 *
 * <p>분류도 순서도 <b>버튼이 아니라 링크</b>다. 클라이언트 상태로 두면 각 분류에 고유
 * URL 이 없어져 검색엔진이 색인할 페이지가 하나로 줄어든다.
 */
export function ProductListView({
  categories,
  products,
  selectedCategoryId,
  keyword = null,
  order = 'recommended',
}: Props) {
  const page = products.data;
  const items = page?.content ?? [];
  const all = categories.data ?? [];
  const current = all.find((c) => c.id === selectedCategoryId) ?? null;
  const currentName = current?.name ?? null;

  /**
   * 1단 메뉴. 자식은 여기 세우지 않는다 — 평평하게 늘어놓으면 「골드바」와
   * 「선물 골드바」가 같은 줄에 나란히 서서, 하나가 다른 하나 안에 든 것이 보이지 않는다.
   */
  const roots = all.filter((c) => c.parentId == null);

  /**
   * 2단 메뉴. 지금 보고 있는 분류의 형제들이다.
   *
   * <p>부모를 골랐으면 그 자식들을, 자식을 골랐으면 같은 부모의 자식들을 세운다.
   * 자식을 고른 뒤에 2단이 사라지면 옆 분류로 건너갈 길이 없어져, 뒤로 가기만 남는다.
   */
  const branchId = current?.parentId ?? selectedCategoryId;
  const children = branchId == null ? [] : all.filter((c) => c.parentId === branchId);

  /**
   * 서브 배너. 하위 분류에 배너가 없으면 상위 분류의 것을 쓴다 — 「골드바」에만 걸어 두면
   * 그 아래 분류 전부에 걸린다. 검색 결과에는 걸지 않는다 (분류 화면이 아니다).
   */
  const branch = all.find((c) => c.id === branchId) ?? null;
  const bannerOwner = keyword ? null : current?.bannerKey ? current : branch?.bannerKey ? branch : null;
  const bannerUrl = mediaUrl(bannerOwner?.bannerKey);
  const bannerMobileUrl = mediaUrl(bannerOwner?.bannerMobileKey);

  /** 지금 조건을 지킨 채 순서만 바꾼 주소. 순서를 바꾸면 첫 쪽으로 돌아간다. */
  const orderHref = (next: ProductOrder) => {
    const query = new URLSearchParams();
    if (selectedCategoryId != null) query.set('categoryId', String(selectedCategoryId));
    if (keyword) query.set('keyword', keyword);
    if (next !== 'recommended') query.set('order', next);
    const text = query.toString();
    return text ? `/shop?${text}` : '/shop';
  };

  return (
    <section className={styles.section}>
      <div className="wrap">
        {bannerUrl && (
          <div className={styles.banner}>
            <picture>
              {bannerMobileUrl && <source media="(max-width: 720px)" srcSet={bannerMobileUrl} />}
              <img src={bannerUrl} alt={`${bannerOwner?.name ?? ''} 안내`} />
            </picture>
          </div>
        )}

        <SectionHead
          as="h1"
          title={keyword ? `‘${keyword}’ 검색 결과` : (currentName ?? '전체 상품')}
          desc="가격은 현재 고시 시세 기준으로 계산되어 표시됩니다"
        />

        {roots.length > 0 && (
          <nav className={styles.tiles} aria-label="카테고리">
            <Link
              href="/shop"
              className={selectedCategoryId === null ? styles.tileOn : styles.tile}
              aria-current={selectedCategoryId === null ? 'page' : undefined}
            >
              <CategoryIcon name="all" />
              <span>전체</span>
            </Link>
            {roots.map((category) => (
              <Link
                key={category.id}
                href={`/shop?categoryId=${category.id}`}
                // 자식을 보고 있어도 부모가 눌린 채로 둔다. 안 그러면 「골드바」 안에
                // 있는데 1단에는 아무것도 눌려 있지 않아, 어디에 와 있는지 사라진다.
                className={branchId === category.id ? styles.tileOn : styles.tile}
                aria-current={branchId === category.id ? 'page' : undefined}
              >
                <CategoryIcon name={category.icon} />
                <span>{category.name}</span>
              </Link>
            ))}
          </nav>
        )}

        {children.length > 0 && (
          <nav className={styles.subTabs} aria-label={`${currentName ?? ''} 하위 분류`}>
            <Link
              href={`/shop?categoryId=${branchId}`}
              className={selectedCategoryId === branchId ? styles.subTabOn : styles.subTab}
            >
              전체
            </Link>
            {children.map((category) => (
              <Link
                key={category.id}
                href={`/shop?categoryId=${category.id}`}
                className={selectedCategoryId === category.id ? styles.subTabOn : styles.subTab}
              >
                {category.name}
              </Link>
            ))}
          </nav>
        )}

        {!page ? (
          <p className={styles.empty}>
            상품 정보를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.
          </p>
        ) : items.length === 0 ? (
          keyword ? (
            // 검색해서 없는 것과 가게에 상품이 없는 것은 다른 말이다. 전에는 둘 다
            // 「판매 중인 상품이 아직 없습니다」라서 가게가 빈 것처럼 읽혔다 (QA-032).
            <div className={styles.empty}>
              <p>
                <strong>‘{keyword}’</strong> 검색 결과가 없습니다.
              </p>
              <p>다른 낱말로 찾아보시거나 전체 상품을 둘러보세요.</p>
              <p>
                <Link href="/shop">전체 상품 보기</Link>
              </p>
            </div>
          ) : (
            <p className={styles.empty}>
              {selectedCategoryId === null
                ? '판매 중인 상품이 아직 없습니다.'
                : '이 카테고리에 판매 중인 상품이 없습니다.'}
            </p>
          )
        ) : (
          <>
            <div className={styles.toolbar}>
              <p className={styles.count}>
                총 <strong className="tabular">{page.totalElements}</strong>개
              </p>
              {/* 순서 고르기. 링크라서 스크립트 없이도 되고, 고른 순서가 주소에 남아
                  그대로 공유된다. 순서는 서버가 세운다 — 가격을 화면에서 비교하지 않는다. */}
              <nav className={styles.orders} aria-label="상품 순서">
                {PRODUCT_ORDERS.map(({ value, label }) => (
                  <Link
                    key={value}
                    href={orderHref(value)}
                    className={order === value ? styles.orderOn : styles.order}
                    aria-current={order === value ? 'true' : undefined}
                    // 순서만 바뀐 같은 화면이다. 맨 위로 튀어 올라가면 배너부터 다시 내려와야 한다.
                    scroll={false}
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
            {/* 카드가 한 줄씩 차례로 올라온다. 지연을 한 줄까지만 쌓는 이유는
                메인과 같다 — 끝까지 쌓으면 뒤쪽 카드가 한참 뒤에 도착해
                "느리게 뜨는 사이트"가 된다. 목록은 메인보다 카드가 훨씬 많아
                그 차이가 더 크게 난다. */}
            <div className={styles.prodGrid}>
              {items.map((product, index) => (
                <Reveal key={product.id} rise="sm" delay={(index % CARDS_PER_ROW) * 70}>
                  <ProductCard product={product} />
                </Reveal>
              ))}
            </div>
            {page.totalPages > 1 && (
              <p className={styles.pager}>
                {page.page + 1} / {page.totalPages} 페이지
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
