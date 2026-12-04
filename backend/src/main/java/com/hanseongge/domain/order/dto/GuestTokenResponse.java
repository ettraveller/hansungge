package com.hanseongge.domain.order.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(name = "GuestTokenResponse", description = "비회원 주문 토큰")
public record GuestTokenResponse(

        @Schema(description = "X-Guest-Token 헤더에 실어 보낼 값") String token,
        @Schema(description = "남은 시간(초)", example = "7200") long expiresInSeconds,
        @Schema(description = "인증된 휴대폰번호 (숫자만)", example = "01012345678") String phone
) {
}
