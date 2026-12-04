package com.hanseongge.domain.order.repository;

import com.hanseongge.domain.order.entity.OrderItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface OrderItemRepository extends JpaRepository<OrderItem, Long> {

    List<OrderItem> findByOrderIdOrderByIdAsc(Long orderId);

    /** 목록 화면에서 주문마다 한 번씩 조회하지 않기 위해 (N+1). */
    List<OrderItem> findByOrderIdInOrderByIdAsc(Collection<Long> orderIds);

    /**
     * 상품별 팔린 수량 — [상품 ID, 수량 합] 의 목록. 상품 목록의 인기순에 쓴다.
     *
     * @param statuses 팔린 것으로 셀 주문 상태 (결제 완료 이후)
     */
    @org.springframework.data.jpa.repository.Query(
            "select i.productId, sum(i.quantity) from OrderItem i, Order o "
            + "where o.id = i.orderId and o.status in :statuses and i.productId in :productIds "
            + "group by i.productId")
    List<Object[]> sumSoldQuantity(
            @org.springframework.data.repository.query.Param("productIds") Collection<Long> productIds,
            @org.springframework.data.repository.query.Param("statuses")
            Collection<com.hanseongge.domain.order.entity.OrderStatus> statuses);
}
