package com.hanseongge.domain.order.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * 비회원 주문서.
 *
 * <p>주문자의 <b>휴대폰번호는 받지 않는다</b> — 문자 인증을 통과한 번호가 토큰에 들어 있고,
 * 그것을 쓴다. 화면이 보낸 번호를 믿으면 인증한 번호와 다른 번호로 주문을 만들 수 있다.
 *
 * <p>금액도 받지 않는다. 품목은 상품·옵션·수량뿐이고, 값은 서버가 그 시점 시세로 매긴다.
 */
@Schema(name = "GuestOrderCreateRequest", description = "비회원 주문서")
public record GuestOrderCreateRequest(

        @Schema(description = "주문자 이름", example = "홍길동")
        @NotBlank(message = "주문하시는 분 이름을 입력해 주세요.")
        @Size(max = 100)
        String ordererName,

        @Schema(description = "주문자 이메일 (선택)", example = "buyer@example.com")
        @Email(message = "이메일 주소를 확인해 주세요.")
        @Size(max = 255)
        String ordererEmail,

        @Schema(description = "주문할 품목. 장바구니 쿠키의 내용이거나 바로 구매의 한 품목")
        @NotEmpty(message = "주문할 상품이 없습니다.")
        @Size(max = 20, message = "한 번에 20가지까지 주문할 수 있습니다.")
        @Valid
        List<OrderCreateRequest.DirectItem> items,

        @Schema(description = "이용약관 동의", requiredMode = Schema.RequiredMode.REQUIRED)
        @AssertTrue(message = "이용약관에 동의해야 주문할 수 있습니다.")
        boolean termsConsent,

        @Schema(description = "비회원 개인정보 수집·이용 동의", requiredMode = Schema.RequiredMode.REQUIRED)
        @AssertTrue(message = "개인정보 수집·이용에 동의해야 주문할 수 있습니다.")
        boolean privacyConsent,

        @Schema(description = "배송지·결제수단·환불규정 동의 — 회원 주문서와 같은 모양")
        @NotNull(message = "배송 정보가 없습니다.")
        @Valid
        OrderCreateRequest order
) {
}
