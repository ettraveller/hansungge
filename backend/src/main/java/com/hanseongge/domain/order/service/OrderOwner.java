package com.hanseongge.domain.order.service;

/**
 * 주문의 주인 — 회원이거나, 문자 인증을 통과한 비회원의 휴대폰번호다.
 *
 * <p>조회·결제·취소가 모두 "이 주문이 이 사람 것인가"를 먼저 묻는다. 회원용과 비회원용을
 * 따로 만들면 그 물음이 두 벌이 되고, 한쪽만 고쳐지는 날이 온다. 그래서 주인을 하나의
 * 값으로 묶어 같은 코드를 지나게 한다.
 *
 * @param userId     회원 id. 비회원이면 null
 * @param guestPhone 비회원의 인증된 휴대폰번호 (숫자만). 회원이면 null
 */
public record OrderOwner(Long userId, String guestPhone) {

    public OrderOwner {
        if ((userId == null) == (guestPhone == null || guestPhone.isBlank())) {
            throw new IllegalArgumentException("주문의 주인은 회원이거나 비회원 번호 중 정확히 하나다");
        }
    }

    public static OrderOwner member(Long userId) {
        return new OrderOwner(userId, null);
    }

    public static OrderOwner guest(String phone) {
        return new OrderOwner(null, phone);
    }

    public boolean isGuest() {
        return userId == null;
    }

    /** 로그에 남길 이름. 번호는 뒤 네 자리만 남긴다. */
    public String describe() {
        if (!isGuest()) {
            return "userId=" + userId;
        }
        String tail = guestPhone.length() <= 4 ? guestPhone : guestPhone.substring(guestPhone.length() - 4);
        return "guest=***" + tail;
    }
}
