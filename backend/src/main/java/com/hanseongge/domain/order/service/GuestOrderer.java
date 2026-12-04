package com.hanseongge.domain.order.service;

/**
 * 비회원 주문자.
 *
 * @param name  주문한 사람의 이름
 * @param phone 문자 인증을 통과한 번호 (숫자만). 화면이 보낸 값이 아니라 토큰에서 꺼낸 값이다
 * @param email 선택. 없으면 null
 */
public record GuestOrderer(String name, String phone, String email) {
}
