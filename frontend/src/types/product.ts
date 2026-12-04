/**
 * 상품 도메인 타입. 백엔드 DTO 와 1:1 대응한다.
 *   CategoryResponse       → Category
 *   ProductSummaryResponse → ProductSummary
 *   ProductDetailResponse  → ProductDetail
 *   ProductOptionResponse  → ProductOption
 */

import type { MetalType, ProductPrice } from '@/types/price';

export type ProductStatus = 'ON_SALE' | 'SOLD_OUT' | 'HIDDEN' | 'DISCONTINUED';

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  ON_SALE: '판매중',
  SOLD_OUT: '품절',
  HIDDEN: '숨김',
  DISCONTINUED: '판매종료',
};

/**
 * ⚠️ 백엔드는 {@code spring.jackson.default-property-inclusion: non_null} 이라
 * <b>null 필드를 응답에서 아예 생략한다.</b> 즉 여기 {@code | null} 로 적힌 값은
 * 런타임에 {@code undefined} 로 도착할 수 있다.
 *
 * 그래서 비교는 반드시 {@code == null} / {@code != null}(느슨한 비교)로 한다 —
 * {@code === null} 은 생략된 필드를 놓친다. 타입에도 {@code ?} 를 붙여 그 사실을 드러낸다.
 */
export interface Category {
  id: number;
  parentId?: number | null;
  name: string;
  sort: number;
  active: boolean;
  /** 분류 화면 맨 위 배너의 미디어 키. 없으면 오지 않는다 */
  bannerKey?: string | null;
  /** 휴대폰용 배너. 없으면 {@link bannerKey} 를 같이 쓴다 */
  bannerMobileKey?: string | null;
  /** 아이콘 이름 ({@code components/category/categoryIcons}) */
  icon?: string | null;
  updatedAt: string;
}

/**
 * 상품 옵션.
 *
 * 공개 응답에서 {@link stock} 은 항상 null 이다 — 정확한 재고는 영업 정보이고,
 * 고객이 알아야 할 것은 {@link inStock}("살 수 있는가") 뿐이다.
 */
export interface ProductOption {
  id: number;
  name: string;
  weightG?: number | null;
  additionalLaborCost: number;
  stock?: number | null;
  inStock: boolean;
  sort: number;
  active: boolean;
}

/**
 * 목록 항목.
 *
 * {@link price} 는 <b>대표가(최저 옵션가)</b>이고, 옵션이 여럿이면 {@link priceFrom} 이
 * true 라 "○○원~" 으로 표시한다. 표시 불가면 price 가 null 이고 priceText 가 "시세문의"다.
 */
export interface ProductSummary {
  id: number;
  categoryId: number;
  name: string;
  thumbnailKey?: string | null;
  metalType?: MetalType | null;
  weightG?: number | null;
  status: ProductStatus;
  price?: number | null;
  priceText: string;
  priceFrom: boolean;
  /** 시세 연동 상품인가. 「시세 반영가」 부연은 이 값일 때만 붙는다 — 고정가에 붙으면 거짓말이다. */
  marketLinked: boolean;
  orderable: boolean;
}

/**
 * 상세.
 *
 * {@link options} 와 {@link prices} 는 <b>같은 순서</b>다. 가격이 이미 계산되어 오므로
 * 프론트엔드가 시세×중량을 다시 계산할 일이 없다 (설계서 원칙 P1).
 */
export interface ProductDetail {
  id: number;
  categoryId: number;
  name: string;
  description?: string | null;
  /** 목록·장바구니·주문서가 쓰는 한 장. galleryKeys 의 첫 장과 같다 */
  thumbnailKey?: string | null;
  /** 상세 위쪽에서 눌러 넘겨 보는 상품 사진 */
  galleryKeys: string[];
  /** 상품 설명 아래에 전체 폭으로 쌓는 상세페이지 이미지. 세로로 길다 */
  detailKeys: string[];
  metalType?: MetalType | null;
  weightG?: number | null;
  purity?: number | null;
  status: ProductStatus;
  /**
   * 주문을 받아 개별 생산하는 상품인가 (V33).
   *
   * <p>구분 표시와 청약철회 안내가 이 값으로 갈린다 (전자상거래법 §17②①).
   * 배송기간은 V41 부터 여기서 갈리지 않는다 — {@link deliveryPeriod} 가 상품마다
   * 들고 있다.
   */
  madeToOrder: boolean;
  /**
   * 이 상품의 배송기간 문구 (V41). 비어 있으면 화면이 기본 문구를 쓴다
   * (`DELIVERY_PERIOD_NOTICE` — 「상품별 상이 · 상세페이지 참조」).
   *
   * <p>⚠️ 비어 있는 상품은 상세 이미지에 기간이 적혀 있어야 한다. PG 심사가
   * 상품페이지 내 기재를 요구하고, 전자상거래법 §13② 의 공급시기 고지다.
   */
  deliveryPeriod?: string | null;
  /** 이 상품의 택배사 (V41). 비어 있으면 「우체국택배」 */
  courier?: string | null;
  /**
   * 카드·간편결제로 살 수 있는 상품인가. false 면 <b>무통장입금 전용</b>이다.
   *
   * <p>순금·순은·골드바·24K·시세 연동 상품은 카드사가 온라인 거래를 제한해 PG 심사를
   * 통과하지 못한다 (2026-11-03 토스페이먼츠 회신). 판정은 서버가 금종과 가격방식에서
   * 내린다 — 화면에서 다시 따지지 않는다.
   *
   * <p>담기 <b>전에</b> 알려야 한다. 주문서까지 가서야 알면 카드로 사려던 사람은
   * 거기서 멈추고 돌아간다.
   */
  cardPayable: boolean;
  options: ProductOption[];
  prices: ProductPrice[];
}
