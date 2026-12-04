import { api } from '@/api/client';
import type { PageResponse } from '@/types/api';
import type { Category, ProductDetail, ProductSummary } from '@/types/product';

export interface ProductListQuery {
  categoryId?: number;
  keyword?: string;
  page?: number;
  size?: number;
  order?: ProductOrder;
}

/**
 * 상품 목록의 순서. 줄은 <b>서버가 세운다</b> — 가격은 서버가 계산한 값이고,
 * 화면이 받은 한 쪽만 다시 줄 세우면 다음 쪽과 순서가 어긋난다.
 */
export type ProductOrder = 'recommended' | 'latest' | 'popular' | 'price_low' | 'price_high';

export const PRODUCT_ORDERS: { value: ProductOrder; label: string }[] = [
  { value: 'recommended', label: '추천순' },
  { value: 'latest', label: '최신순' },
  { value: 'popular', label: '인기순' },
  { value: 'price_low', label: '낮은 가격순' },
  { value: 'price_high', label: '높은 가격순' },
];

/** 주소에서 온 값을 순서로 읽는다. 모르는 값은 추천순. */
export function toProductOrder(raw: string | undefined): ProductOrder {
  return PRODUCT_ORDERS.find((o) => o.value === raw)?.value ?? 'recommended';
}

/**
 * 상품 API.
 *
 * 목록·상세에 <b>가격이 이미 계산되어</b> 담겨 온다. 프론트엔드가 시세×중량을 다시
 * 계산하지 않는 이유는 설계서 원칙 P1 — 계산하는 곳이 둘이 되는 순간 두 값이 어긋난다.
 *
 * 상품 정보 자체는 자주 바뀌지 않지만 <b>가격이 함께 실려 오므로</b> 캐시하지 않는다.
 */
export const productApi = {
  categories: () => api.get<Category[]>('/api/v1/categories', { cache: 'no-store' }),

  list: (query: ProductListQuery = {}) =>
    api.get<PageResponse<ProductSummary>>('/api/v1/products', {
      query: {
        categoryId: query.categoryId,
        keyword: query.keyword,
        page: query.page,
        size: query.size,
        // 추천순은 보내지 않는다 — 서버의 기본이다.
        order: query.order && query.order !== 'recommended' ? query.order : undefined,
      },
      cache: 'no-store',
    }),

  detail: (productId: number) =>
    api.get<ProductDetail>(`/api/v1/products/${productId}`, { cache: 'no-store' }),
};
