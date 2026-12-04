package com.hanseongge.domain.product.repository;

import com.hanseongge.domain.product.entity.Product;
import com.hanseongge.domain.product.entity.ProductStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import java.util.List;

/** 조건이 동적으로 붙는 상품 검색. 구현은 QueryDSL. */
public interface ProductRepositoryCustom {

    /**
     * @param query 서비스가 해석을 마친 조건. 카테고리는 이미 하위까지 펼쳐져 있고,
     *              노출 범위도 서버가 정한 값이 들어 있다
     */
    Page<Product> search(ProductQuery query, Pageable pageable);

    /**
     * 조건에 맞는 상품 전부를 진열 순서로. 많아도 {@code limit} 개까지.
     *
     * <p>가격순·인기순은 DB 가 줄을 세울 수 없다 — 가격은 시세로 계산한 값이고 표에 없다.
     * 그래서 서비스가 전부 받아 계산한 뒤 줄을 세운다.
     */
    List<Product> findAllMatching(ProductQuery query, int limit);

    /** 카테고리에 속한 상품 수. 카테고리 삭제 가능 여부 판단에 쓴다. */
    long countByCategory(Long categoryId, List<ProductStatus> excludedStatuses);
}
