package com.hanseongge.domain.order.controller;

import com.hanseongge.domain.order.dto.GuestOrderCreateRequest;
import com.hanseongge.domain.order.dto.GuestTokenResponse;
import com.hanseongge.domain.order.dto.GuestVerificationRequest;
import com.hanseongge.domain.order.dto.OrderResponse;
import com.hanseongge.domain.order.service.GuestOrderService;
import com.hanseongge.domain.order.service.OrderService;
import com.hanseongge.domain.payment.dto.PaymentConfirmRequest;
import com.hanseongge.domain.payment.service.PaymentService;
import com.hanseongge.domain.shipment.dto.ShipmentResponse;
import com.hanseongge.domain.shipment.service.ShipmentService;
import com.hanseongge.global.auth.GuestOrderTokenProvider;
import com.hanseongge.global.auth.RequestInfo;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * 비회원 주문 API.
 *
 * <h2>로그인 없이 열려 있고, 토큰으로 닫는다</h2>
 * 이 경로는 보안 설정에서 열려 있다 (회원 로그인이 있을 수 없다). 대신 인증 두 개를 뺀
 * 모든 요청이 {@code X-Guest-Token} 을 요구하고, 그 토큰은 문자 인증을 통과해야 받는다.
 * 토큰으로 열리는 것은 <b>그 번호의 비회원 주문</b>뿐이다. 남의 주문번호는 회원 API 와
 * 마찬가지로 404 다.
 *
 * <p>회원용 컨트롤러({@code OrderController}·{@code PaymentController})에 끼워 넣지 않고
 * 따로 둔 이유 — 그쪽은 "로그인한 회원이 있다"를 전제로 쓰여 있다. 한 메서드가 두 가지
 * 주인을 받기 시작하면 그 전제가 조용히 깨진다. 서비스는 같은 것을 쓴다.
 */
@Tag(name = "비회원 주문", description = "휴대폰 인증 / 주문 / 조회 / 결제")
@RestController
@RequestMapping("/api/v1/guest")
@RequiredArgsConstructor
public class GuestOrderController {

    private static final int MAX_SIZE = 50;

    private final GuestOrderService guestOrderService;
    private final OrderService orderService;
    private final PaymentService paymentService;
    private final ShipmentService shipmentService;

    // =================================================================
    // 휴대폰 인증
    // =================================================================

    @Operation(summary = "비회원 주문을 받을 수 있는가",
            description = "문자를 보낼 수 없는 환경이면 available=false 다. 화면이 「비회원으로 주문」을 감춘다.")
    @GetMapping("/availability")
    public ResponseEntity<Map<String, Boolean>> availability() {
        return ResponseEntity.ok(Map.of("available", guestOrderService.isAvailable()));
    }

    @Operation(summary = "인증번호 문자 보내기")
    @PostMapping("/verification/send")
    public ResponseEntity<Void> send(@Valid @RequestBody GuestVerificationRequest request,
                                     HttpServletRequest httpRequest) {
        guestOrderService.sendCode(request.phone(), RequestInfo.from(httpRequest));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "인증번호 확인", description = "통과하면 그 번호에 묶인 2시간짜리 토큰을 준다.")
    @PostMapping("/verification/confirm")
    public ResponseEntity<GuestTokenResponse> confirm(@Valid @RequestBody GuestVerificationRequest request) {
        return ResponseEntity.ok(guestOrderService.confirm(request.phone(), request.code()));
    }

    // =================================================================
    // 주문
    // =================================================================

    @Operation(summary = "비회원 주문서 작성",
            description = "금액과 주문자 번호는 받지 않는다 — 금액은 서버가 계산하고, 번호는 토큰의 것을 쓴다.")
    @PostMapping("/orders")
    public ResponseEntity<OrderResponse> create(
            @RequestHeader(value = GuestOrderTokenProvider.HEADER, required = false) String token,
            @Valid @RequestBody GuestOrderCreateRequest request) {
        return ResponseEntity.ok(guestOrderService.create(token, request));
    }

    @Operation(summary = "비회원 주문 목록", description = "인증한 번호로 한 비회원 주문을 최신순으로.")
    @GetMapping("/orders")
    public ResponseEntity<Page<OrderResponse>> list(
            @RequestHeader(value = GuestOrderTokenProvider.HEADER, required = false) String token,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        int capped = Math.min(Math.max(size, 1), MAX_SIZE);
        return ResponseEntity.ok(orderService.listGuest(
                guestOrderService.ownerOf(token), PageRequest.of(Math.max(page, 0), capped)));
    }

    @Operation(summary = "비회원 주문 상세", description = "남의 주문번호는 404 다.")
    @GetMapping("/orders/{orderNo}")
    public ResponseEntity<OrderResponse> detail(
            @RequestHeader(value = GuestOrderTokenProvider.HEADER, required = false) String token,
            @PathVariable String orderNo) {
        return ResponseEntity.ok(orderService.getMine(guestOrderService.ownerOf(token), orderNo));
    }

    @Operation(summary = "비회원 주문의 배송 정보")
    @GetMapping("/orders/{orderNo}/shipment")
    public ResponseEntity<ShipmentResponse> shipment(
            @RequestHeader(value = GuestOrderTokenProvider.HEADER, required = false) String token,
            @PathVariable String orderNo) {
        return ResponseEntity.ok(shipmentService.mine(guestOrderService.ownerOf(token), orderNo));
    }

    @Operation(summary = "비회원 주문 취소", description = "결제 전에만 된다.")
    @PostMapping("/orders/{orderNo}/cancel")
    public ResponseEntity<OrderResponse> cancel(
            @RequestHeader(value = GuestOrderTokenProvider.HEADER, required = false) String token,
            @PathVariable String orderNo) {
        return ResponseEntity.ok(orderService.cancel(guestOrderService.ownerOf(token), orderNo));
    }

    // =================================================================
    // 결제 — 회원 결제와 같은 서비스를 지난다
    // =================================================================

    @Operation(summary = "결제창 진입")
    @PostMapping("/payments/{orderNo}/ready")
    public ResponseEntity<OrderResponse> ready(
            @RequestHeader(value = GuestOrderTokenProvider.HEADER, required = false) String token,
            @PathVariable String orderNo) {
        return ResponseEntity.ok(paymentService.ready(guestOrderService.ownerOf(token), orderNo));
    }

    @Operation(summary = "결제 승인")
    @PostMapping("/payments/confirm")
    public ResponseEntity<OrderResponse> confirmPayment(
            @RequestHeader(value = GuestOrderTokenProvider.HEADER, required = false) String token,
            @Valid @RequestBody PaymentConfirmRequest request) {
        return ResponseEntity.ok(paymentService.confirm(
                guestOrderService.ownerOf(token), request.orderNo(), request.paymentKey()));
    }

    @Operation(summary = "결제 중단 기록")
    @PostMapping("/payments/{orderNo}/fail")
    public ResponseEntity<Void> fail(
            @RequestHeader(value = GuestOrderTokenProvider.HEADER, required = false) String token,
            @PathVariable String orderNo,
            @RequestParam(required = false) String reason) {
        paymentService.markFailed(guestOrderService.ownerOf(token), orderNo, reason);
        return ResponseEntity.noContent().build();
    }
}
