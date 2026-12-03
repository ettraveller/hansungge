package com.hanseongge.domain.product.repository;

import com.hanseongge.domain.product.entity.ProductOption;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface ProductOptionRepository extends JpaRepository<ProductOption, Long> {

    List<ProductOption> findByProductIdAndActiveTrueOrderBySortAscIdAsc(Long productId);

    List<ProductOption> findByProductIdOrderBySortAscIdAsc(Long productId);

    long countByProductIdAndActiveTrue(Long productId);

    /**
     * 재고를 바꾸려고 읽는다 — 그 행들을 잠근다 (SELECT … FOR UPDATE).
     *
     * <p>재고는 "읽고, 남았는지 보고, 뺀다". 잠그지 않으면 마지막 하나를 두 주문이 동시에
     * 읽어 둘 다 통과하고, 돌려주기와 빼기가 겹치면 한쪽이 지워진다.
     *
     * <p><b>id 순으로 잠근다.</b> 두 주문이 같은 옵션들을 서로 다른 순서로 잠그면 서로를
     * 기다리다 멈춘다. 순서를 하나로 정해 두면 그럴 일이 없다.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM ProductOption o WHERE o.id IN :ids ORDER BY o.id ASC")
    List<ProductOption> findForUpdateByIdIn(@Param("ids") Collection<Long> ids);
}
