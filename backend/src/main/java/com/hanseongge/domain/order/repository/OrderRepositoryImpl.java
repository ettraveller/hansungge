package com.hanseongge.domain.order.repository;

import com.hanseongge.domain.order.dto.AdminOrderSearchCondition;
import com.hanseongge.domain.order.dto.AdminOrderUncheckedCounts;
import com.hanseongge.domain.order.entity.Order;
import com.hanseongge.domain.order.entity.OrderStatus;
import com.hanseongge.domain.order.entity.QOrder;
import com.hanseongge.domain.order.entity.QOrderItem;
import com.hanseongge.domain.shipment.entity.QShipment;
import com.querydsl.core.BooleanBuilder;
import com.querydsl.jpa.JPAExpressions;
import com.querydsl.jpa.impl.JPAQuery;
import com.querydsl.jpa.impl.JPAQueryFactory;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.support.PageableExecutionUtils;

import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 관리자 주문 검색 (QueryDSL).
 *
 * <p>「발송 대기」의 뜻을 여기 한 곳에만 둔다 — <b>결제완료 또는 준비중이면서 송장번호가
 * 없는 주문</b>이다. 화면이나 서비스가 각자 판단하면 목록의 줄 수와 상단의 건수가
 * 어긋나는 날이 온다.
 */
@RequiredArgsConstructor
public class OrderRepositoryImpl implements OrderRepositoryCustom {

    /** 아직 보내지 않은, 보내야 하는 주문의 상태. */
    private static final List<OrderStatus> UNSHIPPED =
            List.of(OrderStatus.PAID, OrderStatus.PREPARING);

    /**
     * 주문일 범위를 해석할 시간대.
     *
     * <p>관리자가 "10월 1일부터"라고 할 때 그것은 한국 시간 00:00 이다. 저장은
     * {@code TIMESTAMPTZ} 라 UTC 기준으로 비교되므로, 날짜를 그대로 쓰면 아홉 시간이
     * 밀려 전날 주문이 섞여 들어온다.
     */
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    private final JPAQueryFactory queryFactory;

    @Override
    public Page<Order> searchForAdmin(AdminOrderSearchCondition condition, Pageable pageable) {
        QOrder order = QOrder.order;
        BooleanBuilder where = buildWhere(condition, order);

        List<Order> content = queryFactory
                .selectFrom(order)
                .where(where)
                // 최신순 고정. 관리자가 보는 것은 늘 "방금 들어온 주문"이다.
                .orderBy(order.orderedAt.desc(), order.id.desc())
                .offset(pageable.getOffset())
                .limit(pageable.getPageSize())
                .fetch();

        JPAQuery<Long> countQuery = queryFactory
                .select(order.count())
                .from(order)
                .where(where);

        return PageableExecutionUtils.getPage(content, pageable, countQuery::fetchOne);
    }

    @Override
    public long countAwaitingShipment() {
        QOrder order = QOrder.order;
        Long count = queryFactory
                .select(order.count())
                .from(order)
                .where(awaitingShipment(order))
                .fetchOne();
        return count == null ? 0 : count;
    }

    /**
     * 상태 탭별 미확인 건수.
     *
     * <p>상태별 집계 한 번 + 발송 대기 한 번, 두 쿼리로 끝낸다. 탭마다 COUNT 를 따로
     * 보내면 탭 수만큼 질의가 나가고, 그 사이 주문이 들어오면 탭끼리 다른 시점을 센다.
     * 「발송 대기」만은 상태 집계로 만들 수 없어(송장번호 유무가 끼므로) 따로 센다 —
     * 판정은 {@link #awaitingShipment}, 목록 필터와 같은 한 곳이다.
     */
    @Override
    public AdminOrderUncheckedCounts countUnchecked() {
        QOrder order = QOrder.order;

        Map<OrderStatus, Long> byStatus = queryFactory
                .select(order.status, order.count())
                .from(order)
                .where(order.adminCheckedAt.isNull())
                .groupBy(order.status)
                .fetch().stream()
                .collect(Collectors.toMap(
                        tuple -> tuple.get(order.status),
                        tuple -> {
                            Long count = tuple.get(order.count());
                            return count == null ? 0L : count;
                        }));

        Long awaiting = queryFactory
                .select(order.count())
                .from(order)
                .where(order.adminCheckedAt.isNull().and(awaitingShipment(order)))
                .fetchOne();

        // 사이드바 배지는 주문이 아니라 품목을 센다 — 한 주문에 상품 셋이면 셋.
        QOrderItem item = QOrderItem.orderItem;
        Long items = queryFactory
                .select(item.count())
                .from(item)
                .where(item.orderId.in(JPAExpressions
                        .select(order.id)
                        .from(order)
                        .where(order.adminCheckedAt.isNull())))
                .fetchOne();

        return new AdminOrderUncheckedCounts(
                awaiting == null ? 0 : awaiting,
                byStatus.values().stream().mapToLong(Long::longValue).sum(),
                byStatus.getOrDefault(OrderStatus.PAID, 0L),
                byStatus.getOrDefault(OrderStatus.SHIPPED, 0L),
                byStatus.getOrDefault(OrderStatus.DELIVERED, 0L),
                byStatus.getOrDefault(OrderStatus.CANCELLED, 0L),
                items == null ? 0 : items);
    }

    private BooleanBuilder buildWhere(AdminOrderSearchCondition c, QOrder order) {
        BooleanBuilder where = new BooleanBuilder();

        if (c.status() != null) {
            where.and(order.status.eq(c.status()));
        }
        if (c.wantsAwaitingOnly()) {
            where.and(awaitingShipment(order));
        }
        if (c.keyword() != null) {
            // 주문번호는 대문자 고정이라 그대로 비교해도 되지만, 받는 분 이름과 한 칸에서
            // 받으므로 둘 다 대소문자를 가리지 않는다.
            // 비회원 주문은 주문자가 받는 분과 다를 수 있다. 전화를 받고 찾을 때는 번호로 찾는다.
            String digits = c.keyword().replaceAll("[^0-9]", "");
            var matches = order.orderNo.containsIgnoreCase(c.keyword())
                    .or(order.receiverName.containsIgnoreCase(c.keyword()))
                    .or(order.ordererName.containsIgnoreCase(c.keyword()));
            if (digits.length() >= 4) {
                matches = matches.or(order.ordererPhone.contains(digits));
            }
            where.and(matches);
        }
        if (c.from() != null) {
            where.and(order.orderedAt.goe(c.from().atStartOfDay(KST).toOffsetDateTime()));
        }
        if (c.to() != null) {
            // 끝 날짜를 포함한다. 관리자가 "10월 31일까지"라고 하면 그날 23:59 주문도 든다.
            where.and(order.orderedAt.loe(c.to().atTime(LocalTime.MAX).atZone(KST).toOffsetDateTime()));
        }
        return where;
    }

    /**
     * 보내야 하는데 아직 송장번호가 없는 주문.
     *
     * <p>{@code NOT EXISTS} 로 쓴다. 왼쪽 조인으로 쓰면 배송 행이 없는 주문과 있는데
     * 번호만 빈 주문을 한 조건으로 묶기 어렵고, 페이지 수를 세는 쿼리에서 중복이 생긴다.
     */
    private com.querydsl.core.types.dsl.BooleanExpression awaitingShipment(QOrder order) {
        QShipment shipment = QShipment.shipment;
        return order.status.in(UNSHIPPED)
                .and(JPAExpressions.selectOne()
                        .from(shipment)
                        .where(shipment.orderId.eq(order.id)
                                .and(shipment.trackingNo.isNotNull())
                                .and(shipment.trackingNo.ne("")))
                        .notExists());
    }
}
