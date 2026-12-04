package com.hanseongge.domain.product.service;

import com.hanseongge.domain.order.entity.OrderStatus;
import com.hanseongge.domain.order.repository.OrderItemRepository;
import com.hanseongge.domain.pricing.dto.PublicPriceQuoteResponse;
import com.hanseongge.domain.pricing.service.PriceCalculationService;
import com.hanseongge.domain.pricing.service.PriceQuote;
import com.hanseongge.domain.product.dto.ProductDetailResponse;
import com.hanseongge.domain.product.dto.ProductOptionResponse;
import com.hanseongge.domain.product.dto.ProductSearchCondition;
import com.hanseongge.domain.product.dto.ProductSort;
import com.hanseongge.domain.product.dto.ProductSummaryResponse;
import com.hanseongge.domain.product.entity.Product;
import com.hanseongge.domain.product.entity.ProductImage;
import com.hanseongge.domain.product.entity.ProductImageKind;
import com.hanseongge.domain.product.entity.ProductOption;
import com.hanseongge.global.dto.PageResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 공개 상품 조회 — 상품 정보 + 계산된 가격을 합쳐 내보낸다.
 *
 * <h2>왜 별도 서비스인가</h2>
 * {@link ProductService} 는 상품을 <b>관리</b>하고, {@link PriceCalculationService} 는 가격을
 * <b>계산</b>한다. 둘을 합쳐 화면 모양으로 만드는 일은 어느 쪽 책임도 아니다. 관리 서비스가
 * 가격 엔진을 알게 되면 상품 등록 코드가 시세 도메인에 묶인다.
 *
 * <h2>가격 산출 실패가 목록 전체를 죽이지 않는다</h2>
 * 상품 하나의 설정이 잘못돼 있어도(중량 누락 등) 그 줄만 "시세문의"로 그리고 나머지는
 * 정상 표시한다. 목록은 수십 개 상품 중 하나 때문에 통째로 500 이 되면 안 된다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProductQueryService {

    /** 줄을 세우려고 한 번에 받는 상품 수의 상한. */
    private static final int SORT_LIMIT = 1000;

    /** 팔린 것으로 세는 주문 상태 — 결제가 끝났고 취소·환불되지 않은 것. */
    private static final List<OrderStatus> SOLD_STATUSES = List.of(
            OrderStatus.PAID, OrderStatus.PREPARING, OrderStatus.SHIPPED, OrderStatus.DELIVERED);

    private final ProductService productService;
    private final OrderItemRepository orderItemRepository;
    private final PriceCalculationService priceCalculationService;

    @Transactional(readOnly = true)
    public PageResponse<ProductSummaryResponse> list(ProductSearchCondition condition, Pageable pageable) {
        return list(condition, ProductSort.RECOMMENDED, pageable);
    }

    /**
     * 손님이 고른 순서로 상품 목록을 낸다.
     *
     * <h2>가격순은 DB 가 세울 수 없다</h2>
     * 판매가는 시세 × 중량 + 공임 … 으로 <b>그때그때 계산한 값</b>이고 표에 없다. 그래서
     * 기본 순서가 아닐 때는 조건에 맞는 상품을 전부 받아 여기서 줄을 세운 뒤 한 쪽을 자른다.
     * 가게의 상품 수(수백 개)에서는 이것이 가장 단순하고 틀리지 않는 길이다.
     * {@link #SORT_LIMIT} 를 넘는 가게가 되면 가격을 표에 적어 두는 쪽으로 옮겨야 한다.
     */
    @Transactional(readOnly = true)
    public PageResponse<ProductSummaryResponse> list(ProductSearchCondition condition,
                                                     ProductSort sort, Pageable pageable) {
        // 공개 조회는 노출 조건을 서버가 강제한다. 클라이언트 파라미터로 뚫을 수 없다.
        if (sort == null || sort == ProductSort.RECOMMENDED) {
            Page<Product> page = productService.search(condition.forPublic(), true, pageable);
            return PageResponse.of(page, this::toSummary);
        }

        List<Product> all = productService.searchAll(condition.forPublic(), true, SORT_LIMIT);
        int from = (int) Math.min(pageable.getOffset(), all.size());
        int to = Math.min(from + pageable.getPageSize(), all.size());

        if (sort == ProductSort.PRICE_LOW || sort == ProductSort.PRICE_HIGH) {
            // 가격은 계산해야 안다 — 전부 요약으로 바꾼 뒤 줄을 세운다.
            // 가격을 보여 줄 수 없는 상품(시세문의)은 어느 쪽이든 맨 뒤다. 0 원으로 치면
            // 「낮은 가격순」의 맨 앞에 서고, 그것은 틀린 안내다 (P6).
            Comparator<BigDecimal> byPrice = sort == ProductSort.PRICE_LOW
                    ? Comparator.naturalOrder() : Comparator.reverseOrder();
            List<ProductSummaryResponse> rows = all.stream()
                    .map(this::toSummary)
                    .sorted(Comparator.comparing(ProductSummaryResponse::price,
                            Comparator.nullsLast(byPrice)))
                    .toList();
            return PageResponse.of(new PageImpl<>(rows.subList(from, to), pageable, rows.size()),
                    row -> row);
        }

        List<Product> ordered = new ArrayList<>(all);
        if (sort == ProductSort.LATEST) {
            ordered.sort(Comparator.comparing(Product::getId).reversed());
        } else {
            // 인기순 — 결제가 끝난 주문에서 팔린 수량. 같으면 진열 순서 그대로 (안정 정렬).
            Map<Long, Long> sold = soldQuantities(all);
            ordered.sort(Comparator.comparing(
                    (Product p) -> sold.getOrDefault(p.getId(), 0L)).reversed());
        }
        return PageResponse.of(new PageImpl<>(ordered.subList(from, to), pageable, ordered.size()),
                this::toSummary);
    }

    private Map<Long, Long> soldQuantities(List<Product> products) {
        if (products.isEmpty()) {
            return Map.of();
        }
        Map<Long, Long> sold = new HashMap<>();
        List<Long> ids = products.stream().map(Product::getId).toList();
        for (Object[] row : orderItemRepository.sumSoldQuantity(ids, SOLD_STATUSES)) {
            sold.put((Long) row[0], ((Number) row[1]).longValue());
        }
        return sold;
    }

    @Transactional(readOnly = true)
    public ProductDetailResponse detail(Long productId) {
        Product product = productService.findVisible(productId);

        List<String> galleryKeys = keysOf(productId, ProductImageKind.GALLERY);
        List<String> detailKeys = keysOf(productId, ProductImageKind.DETAIL);

        List<ProductOption> options = productService.findActiveOptions(productId);

        List<ProductOptionResponse> optionResponses = new ArrayList<>();
        List<PublicPriceQuoteResponse> prices = new ArrayList<>();
        for (ProductOption option : options) {
            optionResponses.add(ProductOptionResponse.forPublic(option));
            prices.add(PublicPriceQuoteResponse.from(quoteSafely(productId, option.getId())));
        }

        return ProductDetailResponse.of(product, galleryKeys, detailKeys, optionResponses, prices);
    }

    // =================================================================
    // 내부
    // =================================================================

    private ProductSummaryResponse toSummary(Product product) {
        List<ProductOption> options = productService.findActiveOptions(product.getId());
        boolean multipleOptions = options.size() > 1;

        PriceQuote representative = priceCalculationService.representativeQuote(product.getId())
                .orElseGet(() -> quoteSafely(product.getId(),
                        options.isEmpty() ? null : options.get(0).getId()));

        return ProductSummaryResponse.of(product, representative, multipleOptions);
    }

    private List<String> keysOf(Long productId, ProductImageKind kind) {
        return productService.findImages(productId, kind).stream()
                .map(ProductImage::getObjectKey)
                .toList();
    }

    /**
     * 가격 산출. 실패해도 예외를 밖으로 내보내지 않는다.
     *
     * <p>{@link PriceCalculationService} 는 "시세 없음"을 이미 상태로 돌려주므로 여기서
     * 잡히는 것은 <b>상품 설정 오류</b>(중량 누락, 배수 0 등)뿐이다. 그런 상품은 화면에서
     * "시세문의"로 보이고, 사실은 WARN 로그로 운영자에게 알린다.
     */
    private PriceQuote quoteSafely(Long productId, Long optionId) {
        try {
            return priceCalculationService.quote(productId, optionId);
        } catch (Exception e) {
            log.warn("[PRODUCT] 가격 산출 실패 — productId={} optionId={} 사유={}. "
                    + "해당 상품만 '시세문의'로 표시합니다.", productId, optionId, e.getMessage());
            return PriceQuote.unavailable(
                    com.hanseongge.domain.pricing.service.PriceStatus.INQUIRY_ONLY,
                    productId, optionId, "가격을 확인할 수 없습니다. 문의해 주세요.");
        }
    }
}
