package com.hanseongge.domain.order.service;

import com.hanseongge.domain.order.dto.GuestOrderCreateRequest;
import com.hanseongge.domain.order.dto.GuestTokenResponse;
import com.hanseongge.domain.order.dto.OrderResponse;
import com.hanseongge.domain.user.entity.VerificationChannel;
import com.hanseongge.domain.user.entity.VerificationPurpose;
import com.hanseongge.domain.user.service.VerificationCodeService;
import com.hanseongge.global.auth.GuestOrderTokenProvider;
import com.hanseongge.global.auth.RequestInfo;
import com.hanseongge.global.error.BusinessException;
import com.hanseongge.global.error.ErrorCode;
import com.hanseongge.global.util.PhoneNumber;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * 비회원 주문의 문 — 휴대폰 인증과 주문서 작성.
 *
 * <h2>무엇으로 본인을 확인하는가</h2>
 * 문자로 보낸 인증번호다. 통과하면 그 번호에 묶인 짧은 토큰을 주고
 * ({@link GuestOrderTokenProvider}), 주문·조회·결제·취소가 모두 그 토큰을 요구한다.
 * 주문번호와 비밀번호만으로 여는 방식은 쓰지 않는다 — 금은 한 건의 금액이 크고,
 * 주문번호(HS+날짜+순번)는 추측하기 쉽다.
 *
 * <h2>주문과 조회가 같은 인증을 쓴다</h2>
 * 「주문하려는 사람」과 「주문을 찾으려는 사람」을 따로 인증하지 않는다. 둘 다 묻는 것은
 * "이 번호가 당신 것인가" 하나이고, 답도 같은 토큰이다.
 *
 * <p>⚠️ 인증번호 대조({@link #confirm})는 <b>트랜잭션 밖</b>에서 한다. 틀렸다고 예외를 던지는
 * 자리가 시도 횟수를 올린 트랜잭션 안이면 횟수가 함께 되돌아가, 아무리 틀려도 막히지 않는다
 * ({@code VerificationCodeService#confirm} 주석).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GuestOrderService {

    private final VerificationCodeService codeService;
    private final GuestOrderTokenProvider tokenProvider;
    private final OrderService orderService;

    /** 지금 비회원 주문을 받을 수 있는가 — 문자를 보낼 수 있어야 한다. */
    public boolean isAvailable() {
        return codeService.isSmsAvailable();
    }

    /** 인증번호를 문자로 보낸다. 재발송 간격과 시간당 한도는 인증번호 서비스가 지킨다. */
    public void sendCode(String rawPhone, RequestInfo requestInfo) {
        String phone = requirePhone(rawPhone);
        if (!isAvailable()) {
            throw new BusinessException(ErrorCode.GUEST_ORDER_UNAVAILABLE);
        }
        codeService.issue(VerificationChannel.SMS, phone, VerificationPurpose.GUEST_ORDER,
                requestInfo, true);
    }

    /** 인증번호를 확인하고 토큰을 준다. 통과한 번호는 바로 소진한다. */
    public GuestTokenResponse confirm(String rawPhone, String code) {
        String phone = requirePhone(rawPhone);
        if (code == null || code.isBlank()) {
            throw new BusinessException(ErrorCode.VERIFICATION_CODE_INVALID);
        }
        Long codeId = codeService
                .confirm(VerificationChannel.SMS, phone, code.trim(), VerificationPurpose.GUEST_ORDER)
                .orElseThrow(() -> new BusinessException(ErrorCode.VERIFICATION_CODE_INVALID));
        codeService.consume(codeId);

        log.info("[GUEST] 휴대폰 인증 통과 {}", OrderOwner.guest(phone).describe());
        return new GuestTokenResponse(tokenProvider.issue(phone), tokenProvider.ttlSeconds(), phone);
    }

    /** 토큰에서 주문의 주인을 꺼낸다. 없거나 만료됐으면 「다시 인증」이다. */
    public OrderOwner ownerOf(String token) {
        return OrderOwner.guest(tokenProvider.parse(token));
    }

    /** 비회원 주문서를 만든다. 주문자 번호는 토큰의 것을 쓴다. */
    public OrderResponse create(String token, GuestOrderCreateRequest request) {
        String phone = tokenProvider.parse(token);
        String email = request.ordererEmail() == null || request.ordererEmail().isBlank()
                ? null : request.ordererEmail().trim();
        GuestOrderer orderer = new GuestOrderer(request.ordererName().trim(), phone, email);
        return orderService.createForGuest(orderer, request.order(), request.items());
    }

    private String requirePhone(String raw) {
        if (!PhoneNumber.isValid(raw)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "휴대폰번호를 확인해 주세요.");
        }
        return PhoneNumber.normalize(raw);
    }
}
