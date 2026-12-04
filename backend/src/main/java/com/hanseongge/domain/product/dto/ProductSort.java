package com.hanseongge.domain.product.dto;

import java.util.Locale;

/**
 * 손님이 고르는 상품 목록의 순서.
 *
 * <p>주소의 {@code order} 로 받는다. {@code sort} 는 쓰지 않는다 — 스프링의
 * {@code Pageable} 이 그 이름을 먼저 가져가 엔티티 필드 이름으로 읽는다.
 */
public enum ProductSort {

    /** 관리자가 정한 진열 순서. 아무것도 고르지 않았을 때. */
    RECOMMENDED,
    /** 최근에 올린 것부터. */
    LATEST,
    /** 많이 팔린 것부터 (결제가 끝난 주문의 수량). */
    POPULAR,
    /** 싼 것부터. 가격을 보여 줄 수 없는 상품(시세문의)은 맨 뒤. */
    PRICE_LOW,
    /** 비싼 것부터. 가격을 보여 줄 수 없는 상품은 맨 뒤. */
    PRICE_HIGH;

    /** 모르는 값은 기본 순서로 읽는다. 주소를 고쳐 넣었다고 400 을 줄 일이 아니다. */
    public static ProductSort parse(String raw) {
        if (raw == null || raw.isBlank()) {
            return RECOMMENDED;
        }
        try {
            return valueOf(raw.trim().toUpperCase(Locale.ROOT).replace('-', '_'));
        } catch (IllegalArgumentException e) {
            return RECOMMENDED;
        }
    }
}
