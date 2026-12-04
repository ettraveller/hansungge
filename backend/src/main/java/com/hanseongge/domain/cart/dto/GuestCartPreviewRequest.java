package com.hanseongge.domain.cart.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * 비회원 장바구니 미리보기 — 브라우저 쿠키에 담아 둔 줄을 그대로 보낸다.
 *
 * <p><b>금액 필드가 없다.</b> 쿠키에는 상품·옵션·수량만 있고, 금액은 볼 때마다 서버가
 * 계산한다 (원칙 P1). 쿠키는 손님이 고칠 수 있는 값이라 금액을 담아 두면 안 된다.
 *
 * <p>줄 수 상한은 쿠키 크기(4KB)와, 로그인 없이 부를 수 있는 자리라는 점 때문이다 —
 * 줄마다 가격 계산이 한 번씩 돈다.
 */
@Schema(name = "GuestCartPreviewRequest", description = "비회원 장바구니 미리보기")
public record GuestCartPreviewRequest(

        @NotNull(message = "담긴 상품이 없습니다.")
        @Size(max = MAX_LINES, message = "장바구니에는 " + MAX_LINES + "종류까지 담을 수 있습니다.")
        @Valid
        List<Line> items
) {

    /** 비회원 장바구니 줄 수 상한. 화면의 쿠키 상한과 같은 값이다. */
    public static final int MAX_LINES = 20;

    @Schema(name = "GuestCartLine", description = "비회원 장바구니 한 줄")
    public record Line(

            @Schema(description = "상품 ID", example = "3")
            @NotNull(message = "상품을 선택해 주세요.")
            Long productId,

            @Schema(description = "옵션 ID. 비우면 기본 옵션을 쓴다", example = "3")
            Long optionId,

            @Schema(description = "수량", example = "1")
            @NotNull(message = "수량을 입력해 주세요.")
            @Min(value = 1, message = "수량은 1개 이상이어야 합니다.")
            @Max(value = 99, message = "99개까지 담을 수 있습니다.")
            Integer quantity
    ) {}
}
