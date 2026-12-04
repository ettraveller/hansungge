package com.hanseongge.domain.payment.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hanseongge.domain.order.dto.OrderResponse;
import com.hanseongge.domain.order.entity.Order;
import com.hanseongge.domain.order.entity.OrderItem;
import com.hanseongge.domain.order.entity.OrderStatus;
import com.hanseongge.domain.order.repository.OrderRepository;
import com.hanseongge.domain.order.service.OrderOwner;
import com.hanseongge.domain.order.service.OrderService;
import com.hanseongge.domain.payment.dto.PaymentConfigResponse;
import com.hanseongge.domain.payment.entity.Payment;
import com.hanseongge.domain.payment.entity.PaymentTransaction;
import com.hanseongge.domain.payment.repository.PaymentRepository;
import com.hanseongge.domain.payment.repository.PaymentTransactionRepository;
import com.hanseongge.global.error.BusinessException;
import com.hanseongge.global.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/**
 * 결제 (STEP 14) — 토스페이먼츠.
 *
 * <h2>승인 흐름</h2>
 * <pre>
 *   1. 화면이 /payments/ready 로 결제 정보를 받는다 (clientKey, 주문번호, 금액)
 *   2. 브라우저가 토스 결제창을 띄운다
 *   3. 토스가 successUrl 로 paymentKey·orderId·amount 를 붙여 돌려보낸다
 *   4. 화면이 /payments/confirm 을 부르고, **서버가** 토스에 승인을 요청한다
 * </pre>
 *
 * <h2>브라우저가 보낸 금액을 쓰지 않는다</h2>
 * 4번에서 토스에 보내는 금액은 <b>우리 DB 의 주문 금액</b>이다. 쿼리로 넘어온 금액을 그대로
 * 보내면, 주소창에서 {@code amount} 를 1000 으로 고친 요청이 그대로 승인된다.
 * 승인 응답의 금액도 주문 금액과 다시 대조한다 — 확인을 한 곳에만 두면 그 한 곳이 틀렸을 때
 * 막을 것이 없다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentService {

    private final TossPaymentClient tossClient;
    private final PaymentRepository paymentRepository;
    private final PaymentTransactionRepository transactionRepository;
    private final OrderService orderService;
    private final OrderRepository orderRepository;
    private final ObjectMapper objectMapper;

    /**
     * 화면이 결제를 안내하기 위해 필요한 것. clientKey 는 공개해도 되는 값이다.
     *
     * <p>무통장 계좌도 함께 준다. 결제창을 띄우는 길과 계좌로 받는 길이 둘 다 「결제 설정」
     * 이고, 주문서가 두 수단을 한 화면에서 보여주려면 둘을 한 번에 알아야 한다.
     */
    @Transactional(readOnly = true)
    public PaymentConfigResponse config() {
        PaymentConfigResponse.BankAccount account = orderService.bankAccount()
                .map(a -> new PaymentConfigResponse.BankAccount(a.bank(), a.number(), a.holder()))
                .orElse(null);
        return new PaymentConfigResponse(
                tossClient.isConfigured(), tossClient.clientKey(), tossClient.isTestMode(),
                account, orderService.depositDueHours());
    }

    /**
     * 결제창을 띄우기 직전. 주문을 "결제 진행 중"으로 옮기고 결제 시도 행을 만든다.
     *
     * <p>여기서 상태를 옮겨 두면, 나중에 <b>결제창까지 갔다가 돌아오지 않은 주문</b>을
     * 가려낼 수 있다. 그 주문들은 사람이 PG 관리자 화면과 대조해야 하는데, 표시가 없으면
     * 무엇을 대조해야 하는지조차 알 수 없다.
     */
    @Transactional
    public OrderResponse ready(Long userId, String orderNo) {
        return ready(OrderOwner.member(userId), orderNo);
    }

    /** 결제창 진입 — 회원과 비회원이 함께 지난다. */
    @Transactional
    public OrderResponse ready(OrderOwner owner, String orderNo) {
        if (!tossClient.isConfigured()) {
            throw new BusinessException(ErrorCode.PAYMENT_UNAVAILABLE);
        }
        Order order = orderService.requireOrderForUpdate(owner, orderNo);
        requireGatewayOrder(order);
        order.markPaymentPending();

        paymentRepository.save(Payment.ready(
                order.getId(), TossPaymentClient.PROVIDER, order.getTotalAmount()));

        List<OrderItem> items = orderService.itemsOf(order.getId());
        log.info("[PAY] 결제창 진입 orderNo={} amount={}", orderNo, order.getTotalAmount());
        return OrderResponse.of(order, items);
    }

    /**
     * 승인. 토스에 실제로 물어보고, 금액이 맞을 때만 주문을 결제 완료로 옮긴다.
     *
     * @param paymentKey 토스가 성공 주소에 붙여 보낸 거래 키
     */
    @Transactional
    public OrderResponse confirm(Long userId, String orderNo, String paymentKey) {
        return confirm(OrderOwner.member(userId), orderNo, paymentKey);
    }

    /** 승인 — 회원과 비회원이 함께 지난다. */
    @Transactional
    public OrderResponse confirm(OrderOwner owner, String orderNo, String paymentKey) {
        if (!tossClient.isConfigured()) {
            throw new BusinessException(ErrorCode.PAYMENT_UNAVAILABLE);
        }
        // 주문을 잠그고 시작한다. 승인을 기다리는 사이 취소·방치 주문 정리가 이 주문을
        // 접고 재고를 돌려주면, 승인이 그 위에 「결제 완료」를 덮어 쓴다.
        Order order = orderService.requireOrderForUpdate(owner, orderNo);
        List<OrderItem> items = orderService.itemsOf(order.getId());

        // 같은 승인이 두 번 도착하는 것은 PG 에서 정상이다(재시도·새로고침).
        // 이미 처리했으면 오류가 아니라 기존 결과를 돌려준다.
        String idempotencyKey = TossPaymentClient.PROVIDER + ":APPROVE:" + paymentKey;
        if (transactionRepository.existsByIdempotencyKey(idempotencyKey)) {
            log.info("[PAY] 이미 처리한 승인입니다. orderNo={}", orderNo);
            return OrderResponse.of(order, items);
        }

        // 토스에 묻기 전에 본다. 승인부터 받으면 돈이 먼저 빠져나가고 사람이 환불해야 한다.
        requireGatewayOrder(order);
        if (order.getStatus() == OrderStatus.PAID) {
            // 웹훅이 먼저 처리했다. 다시 승인을 요청하지 않는다.
            return OrderResponse.of(order, items);
        }
        if (!order.getStatus().isPayable()) {
            throw new BusinessException(ErrorCode.ORDER_STATUS_INVALID);
        }

        Payment payment = latestReady(order)
                .orElseGet(() -> paymentRepository.save(Payment.ready(
                        order.getId(), TossPaymentClient.PROVIDER, order.getTotalAmount())));

        JsonNode response;
        try {
            // ⚠️ 브라우저가 보낸 금액이 아니라 **주문 금액**을 보낸다.
            response = tossClient.confirm(paymentKey, orderNo, order.getTotalAmount());
        } catch (PaymentApprovalException e) {
            payment.fail();
            record(payment, "APPROVE", requestOf(paymentKey, orderNo, order.getTotalAmount()),
                    null, false, null);
            throw new BusinessException(ErrorCode.PAYMENT_APPROVAL_FAILED);
        }

        settle(order, payment, paymentKey, response, idempotencyKey);
        return OrderResponse.of(order, items);
    }

    /**
     * 승인 결과를 우리 쪽에 반영한다. 화면 경로와 웹훅이 함께 쓴다.
     *
     * <p>두 경로가 각자 이 일을 하면, 한쪽만 고쳤을 때 <b>결제된 주문과 결제되지 않은 주문이
     * 같은 조건에서 갈린다.</b> 금액 대조도 한 곳에만 있어야 빠뜨리지 않는다.
     *
     * @throws BusinessException 승인 금액이 주문 금액과 다를 때
     */
    private void settle(Order order, Payment payment, String paymentKey,
                        JsonNode response, String idempotencyKey) {
        BigDecimal approved = approvedAmountOf(response);
        String orderNo = order.getOrderNo();

        // 승인은 됐는데 금액이 다르다 — 여기서 멈추면 고객 돈이 묶인다. 사람이 즉시 봐야 한다.
        if (approved == null || approved.compareTo(order.getTotalAmount()) != 0) {
            log.error("[PAY] ⚠️ 승인 금액 불일치. 수동 취소 필요 orderNo={} 주문={} 승인={} paymentKey={}",
                    orderNo, order.getTotalAmount(), approved, paymentKey);
            payment.fail();
            record(payment, "APPROVE", requestOf(paymentKey, orderNo, order.getTotalAmount()),
                    response, false, idempotencyKey);
            throw new BusinessException(ErrorCode.PAYMENT_AMOUNT_MISMATCH);
        }

        // 무통장으로 받은 주문에 PG 승인이 도착했다 (웹훅으로만 올 수 있다 — 화면 경로는
        // 승인 전에 막는다). 카드로 팔지 않는 상품일 수 있으므로 결제 완료로 넘기지 않는다.
        if (order.isBankTransfer()) {
            log.error("[PAY] ⚠️ 무통장 주문에 PG 승인이 도착했습니다. 수동 환불 필요 "
                    + "orderNo={} amount={} paymentKey={}", orderNo, approved, paymentKey);
            record(payment, "APPROVE", requestOf(paymentKey, orderNo, order.getTotalAmount()),
                    response, false, idempotencyKey);
            throw new BusinessException(ErrorCode.ORDER_BANK_TRANSFER_ONLY);
        }

        // 방치 주문 정리(StaleOrderSweeper)가 먼저 접은 뒤에 승인이 도착할 수 있다.
        // 돈은 이미 빠져나갔으므로 사람이 환불해야 한다 — 조용히 넘기면 아무도 모른다.
        if (!order.getStatus().isPayable() && order.getStatus() != OrderStatus.PAID) {
            log.error("[PAY] ⚠️ 결제할 수 없는 주문에 승인이 도착했습니다. 수동 환불 필요 "
                    + "orderNo={} status={} amount={} paymentKey={}",
                    orderNo, order.getStatus(), approved, paymentKey);
            record(payment, "APPROVE", requestOf(paymentKey, orderNo, order.getTotalAmount()),
                    response, false, idempotencyKey);
            throw new BusinessException(ErrorCode.ORDER_STATUS_INVALID);
        }

        payment.approve(paymentKey, textOf(response, "method"), approved, approvedAtOf(response));
        order.markPaid(approved);
        record(payment, "APPROVE", requestOf(paymentKey, orderNo, order.getTotalAmount()),
                response, true, idempotencyKey);

        // 여기서 장바구니를 비운다. 주문서를 만들 때가 아니라 <b>돈이 오간 뒤</b>다 —
        // 결제창에서 그만둔 고객이 돌아왔을 때 담아 둔 것이 그대로 있어야 한다.
        //
        // 화면 경로와 웹훅이 모두 이 메서드를 지나므로 어느 쪽으로 승인이 와도 비워진다.
        // 실패해도 승인을 되돌리지 않는다 — 장바구니가 남는 것보다 결제가 뒤집히는 것이
        // 훨씬 나쁘다.
        try {
            orderService.clearOrdered(order.getUserId(), orderService.itemsOf(order.getId()));
        } catch (RuntimeException e) {
            log.warn("[PAY] 결제 후 장바구니를 비우지 못했습니다. orderNo={}", orderNo, e);
        }

        log.info("[PAY] 승인 완료 orderNo={} amount={} method={}", orderNo, approved, payment.getMethod());
    }

    /**
     * 토스 웹훅으로 들어온 승인을 반영한다.
     *
     * <h2>웹훅 본문을 믿지 않는다</h2>
     * 토스 웹훅에는 서명이 없다 — 주소만 알면 누구나 "결제됐다"고 알릴 수 있다. 그래서 본문에서는
     * {@code paymentKey} 만 꺼내 쓰고, <b>토스에 직접 되물어</b> 그 응답으로만 판단한다.
     * 주문번호도 그 응답의 것을 쓴다.
     *
     * <h2>왜 필요한가</h2>
     * 고객이 결제를 마치고 <b>성공 화면에 돌아오지 못하면</b>(창을 닫았거나 네트워크가 끊겼거나)
     * 승인이 우리 DB 에 남지 않는다. 돈은 빠져나갔는데 주문은 미결제인 상태가 된다.
     * 웹훅이 그 구멍을 메운다.
     */
    @Transactional
    public void settleFromWebhook(String paymentKey) {
        if (!tossClient.isConfigured() || paymentKey == null || paymentKey.isBlank()) {
            return;
        }

        String idempotencyKey = TossPaymentClient.PROVIDER + ":APPROVE:" + paymentKey;
        if (transactionRepository.existsByIdempotencyKey(idempotencyKey)) {
            // 화면 경로가 이미 처리했다. 정상이다 — 웹훅과 화면은 원래 겹친다.
            return;
        }

        JsonNode response = tossClient.lookup(paymentKey);
        String status = textOf(response, "status");
        if (!"DONE".equals(status)) {
            // 취소·실패·대기 상태의 알림이다. 승인만 여기서 다룬다.
            log.info("[PAY] 웹훅 — 승인이 아닌 상태라 넘어간다. status={} paymentKey={}", status, paymentKey);
            return;
        }

        String orderNo = textOf(response, "orderId");
        Order order = orderNo == null ? null
                : orderRepository.findForUpdateByOrderNo(orderNo).orElse(null);
        if (order == null) {
            log.error("[PAY] ⚠️ 웹훅이 가리키는 주문이 없습니다. 수동 확인 필요 orderNo={} paymentKey={}",
                    orderNo, paymentKey);
            return;
        }
        if (order.getStatus() == OrderStatus.PAID) {
            return;
        }

        Payment payment = latestReady(order)
                .orElseGet(() -> paymentRepository.save(Payment.ready(
                        order.getId(), TossPaymentClient.PROVIDER, order.getTotalAmount())));

        log.info("[PAY] 웹훅으로 승인을 반영합니다. orderNo={} paymentKey={}", orderNo, paymentKey);
        settle(order, payment, paymentKey, response, idempotencyKey);
    }

    /**
     * 결제창에서 고객이 취소하거나 실패했을 때. <b>주문을 접고 재고를 돌려준다.</b>
     *
     * <h2>왜 바꿨나 (2026-10-30)</h2>
     * 전에는 주문을 살려 뒀다. "다른 카드로 다시 내려 할 때 처음부터 담아야 한다"는
     * 이유였는데, <b>그 전제가 틀렸다.</b> 장바구니는 결제가 성공해야 비워진다
     * ({@code clearOrdered} 는 {@link #settle} 에서만 불린다) — 결제를 취소한 고객의
     * 장바구니에는 상품이 그대로 있고, 배송지도 저장돼 있어 다시 주문하는 데 두 번만
     * 누르면 된다.
     *
     * <p>대신 치르던 대가가 컸다. 재고는 주문서를 만들 때 가져가므로, 결제창을 닫고
     * 나간 주문이 그 재고를 계속 물고 있었다. 재고가 1개인 상품은 누가 결제창까지
     * 갔다 돌아오기만 해도 그동안 다른 사람에게 <b>품절로 보인다.</b>
     *
     * <h2>재고만 돌려주고 주문은 남기지 않는다</h2>
     * 그렇게 하면 같은 주문으로 다시 결제할 때 재고를 다시 가져가지 않는다 — 그 사이
     * 남이 마지막 하나를 사 갔어도 결제가 통과해, 한 물건을 두 사람에게 판 셈이 된다.
     * 주문을 통째로 접어야 다음 주문이 재고를 정상으로 다시 집는다.
     */
    @Transactional
    public void markFailed(Long userId, String orderNo, String reason) {
        markFailed(OrderOwner.member(userId), orderNo, reason);
    }

    /** 결제 중단 — 회원과 비회원이 함께 지난다. */
    @Transactional
    public void markFailed(OrderOwner owner, String orderNo, String reason) {
        Order order = orderService.requireOrderForUpdate(owner, orderNo);
        latestReady(order).ifPresent(payment -> {
            payment.fail();
            record(payment, "APPROVE", Map.of("reason", reason == null ? "" : reason),
                    null, false, null);
        });

        /*
         * 이미 결제된 주문에 뒤늦게 실패 통지가 도착할 수 있다 (창은 닫았는데 승인이
         * 먼저 들어온 경우). 그때 접으면 받은 돈의 주문을 지우는 것이라, 접을 수 있는
         * 상태인지 먼저 본다.
         */
        if (!order.getStatus().isCancellableByCustomer()) {
            log.info("[PAY] 결제 중단 통지가 왔지만 접을 수 없는 상태다. 그대로 둔다 "
                    + "orderNo={} status={}", orderNo, order.getStatus());
            return;
        }

        order.cancel();
        orderService.restoreStock(orderService.itemsOf(order.getId()));
        log.info("[PAY] 결제 중단 — 주문을 접고 재고를 돌려주었습니다 orderNo={} reason={}",
                orderNo, reason);
    }

    // =================================================================
    // 내부
    // =================================================================

    /**
     * 결제창으로 낼 수 있는 주문인가.
     *
     * <p>카드로 팔 수 없는 상품(골드바 등)은 주문을 만들 때 무통장으로만 받는다
     * ({@code OrderService.resolvePaymentMethod}). 그 검사가 주문 생성에만 있으면, 무통장으로
     * 만든 주문번호를 들고 결제창 주소로 오는 것만으로 카드 결제가 된다.
     * 결제창으로 가는 길목마다 다시 본다.
     */
    private static void requireGatewayOrder(Order order) {
        if (order.isBankTransfer()) {
            throw new BusinessException(ErrorCode.ORDER_BANK_TRANSFER_ONLY);
        }
    }

    private java.util.Optional<Payment> latestReady(Order order) {
        return paymentRepository.findByOrderIdOrderByIdDesc(order.getId()).stream()
                .filter(payment -> !payment.isApproved())
                .findFirst();
    }

    private Map<String, Object> requestOf(String paymentKey, String orderNo, BigDecimal amount) {
        return Map.of("paymentKey", paymentKey, "orderId", orderNo, "amount", amount);
    }

    /**
     * 요청·응답 원문을 남긴다.
     *
     * <p>기록에 실패해도 결제 자체를 되돌리지 않는다 — 승인은 이미 일어난 일이고,
     * 기록이 없다고 고객의 결제를 무를 수는 없다. 대신 로그로 크게 남긴다.
     */
    private void record(Payment payment, String txType, Object request, JsonNode response,
                        boolean success, String idempotencyKey) {
        try {
            transactionRepository.save(PaymentTransaction.of(
                    payment.getId(), txType,
                    objectMapper.writeValueAsString(request),
                    response == null ? null : objectMapper.writeValueAsString(masked(response)),
                    success, idempotencyKey));
        } catch (Exception e) {
            log.error("[PAY] ⚠️ 거래 기록을 남기지 못했습니다. paymentId={} success={}",
                    payment.getId(), success, e);
        }
    }

    /**
     * 카드번호를 가린다.
     *
     * <p>토스는 이미 마스킹해서 주지만, 규격이 바뀌면 그 순간부터 우리 DB 에 카드번호가
     * 쌓인다. 받은 값을 그대로 믿지 않는다.
     */
    private JsonNode masked(JsonNode response) {
        JsonNode card = response.get("card");
        if (card != null && card.has("number")) {
            ((com.fasterxml.jackson.databind.node.ObjectNode) card).put("number", "****");
        }
        return response;
    }

    private static BigDecimal approvedAmountOf(JsonNode response) {
        JsonNode node = response == null ? null : response.get("totalAmount");
        return node == null || !node.isNumber() ? null : node.decimalValue();
    }

    private static OffsetDateTime approvedAtOf(JsonNode response) {
        String text = textOf(response, "approvedAt");
        try {
            return text == null ? null : OffsetDateTime.parse(text);
        } catch (RuntimeException e) {
            // 시각을 못 읽었다고 승인을 무를 수는 없다. 지금 시각으로 둔다.
            log.warn("[PAY] approvedAt 을 읽지 못했습니다: {}", text);
            return null;
        }
    }

    private static String textOf(JsonNode response, String field) {
        JsonNode node = response == null ? null : response.get(field);
        return node == null || node.isNull() ? null : node.asText();
    }
}
