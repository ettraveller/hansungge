-- V50: 비회원 주문 (2026-12-03)
--
-- 가입하지 않고도 주문할 수 있게 한다. 비회원은 <b>문자 인증을 통과한 휴대폰번호</b>가
-- 주문의 주인이다 — 주문도, 나중의 조회·취소도 그 번호로 인증해야 열린다.
--
-- 그동안 주문은 반드시 회원의 것이었다 (user_id NOT NULL). 이제 둘 중 하나다:
--   회원 주문   — user_id 가 있다
--   비회원 주문 — user_id 가 없고 주문자 이름·휴대폰·동의 시각이 있다
-- 어느 쪽도 아닌 주문(주인 없는 주문)은 CHECK 가 막는다.
ALTER TABLE orders ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE orders
    -- 주문한 사람. 받는 사람(receiver_*)과 다를 수 있다 — 선물로 보내는 주문.
    ADD COLUMN orderer_name     VARCHAR(100),
    -- 문자 인증을 통과한 번호. 숫자만 (PhoneNumber.normalize).
    ADD COLUMN orderer_phone    VARCHAR(30),
    -- 선택. 받아 두면 연락할 길이 하나 더 생긴다.
    ADD COLUMN orderer_email    VARCHAR(255),
    -- 이용약관과 비회원 개인정보 수집·이용에 동의한 시각. 회원은 가입 때 동의하므로 비어 있다.
    ADD COLUMN guest_consent_at TIMESTAMPTZ;

ALTER TABLE orders
    ADD CONSTRAINT chk_order_owner CHECK (
        user_id IS NOT NULL
        OR (orderer_name IS NOT NULL AND orderer_phone IS NOT NULL AND guest_consent_at IS NOT NULL)
    );

-- 비회원 주문조회 — 인증한 번호의 주문을 최신순으로.
CREATE INDEX idx_order_guest_phone ON orders (orderer_phone, ordered_at DESC) WHERE user_id IS NULL;

-- 인증번호의 쓰임에 「비회원 주문」을 더한다. 로그인용 번호가 여기서 통하면 안 된다.
ALTER TABLE verification_codes DROP CONSTRAINT IF EXISTS chk_vc_purpose;
ALTER TABLE verification_codes
    ADD CONSTRAINT chk_vc_purpose
        CHECK (purpose IN ('LOGIN', 'EMAIL_VERIFY', 'PASSWORD_RESET', 'EMAIL_CHANGE', 'GUEST_ORDER'));
