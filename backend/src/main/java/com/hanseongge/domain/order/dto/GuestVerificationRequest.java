package com.hanseongge.domain.order.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** 비회원 휴대폰 인증 — 번호 보내기와 확인이 함께 쓴다. */
@Schema(name = "GuestVerificationRequest", description = "비회원 휴대폰 인증")
public record GuestVerificationRequest(

        @Schema(description = "휴대폰번호", example = "010-1234-5678")
        @NotBlank(message = "휴대폰번호를 입력해 주세요.")
        @Size(max = 30)
        String phone,

        @Schema(description = "문자로 받은 인증번호. 보내기 요청에서는 비운다", example = "123456")
        @Size(max = 10)
        String code
) {
}
