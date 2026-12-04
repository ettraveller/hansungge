package com.hanseongge.global.auth;

import com.hanseongge.global.error.BusinessException;
import com.hanseongge.global.error.ErrorCode;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Set;
import java.util.UUID;

/**
 * 비회원 주문 토큰 — 문자 인증을 통과한 휴대폰번호 하나에 묶인 짧은 통행증.
 *
 * <h2>회원 토큰과 섞이지 않는다</h2>
 * 서명키는 같이 쓰지만 audience 가 {@code "guest"} 다. 회원 필터는 {@code "user"} 만 받으므로
 * 이 토큰으로 회원 API 를 부를 수 없고, 회원 토큰을 여기에 넣어도 통하지 않는다.
 * 보내는 자리도 다르다 — {@code Authorization} 이 아니라 {@code X-Guest-Token} 헤더다.
 *
 * <h2>열 수 있는 것</h2>
 * 그 번호로 한 <b>비회원 주문</b>뿐이다. 같은 번호의 회원이 있어도 회원 주문은 열리지 않는다
 * ({@code Order#requireOwnedBy}).
 *
 * <h2>짧게, 그리고 회수하지 않는다</h2>
 * 두 시간이다. 주문서를 쓰고 결제를 마치기에 넉넉하고, 공용 PC 에 남아도 오래 살지 않는다.
 * 서버에 저장하지 않으므로 중간에 회수할 수는 없다 — 그래서 길게 주지 않는다.
 */
@Slf4j
@Component
public class GuestOrderTokenProvider {

    public static final String HEADER = "X-Guest-Token";

    private static final String AUDIENCE_GUEST = "guest";
    private static final String CLAIM_TYPE = "typ";
    private static final String TYPE_GUEST_ORDER = "guest-order";
    private static final Duration TTL = Duration.ofHours(2);

    private final SecretKey key;
    private final String issuer;

    public GuestOrderTokenProvider(JwtSigningKey signingKey) {
        this.key = signingKey.key();
        this.issuer = signingKey.issuer();
    }

    public String issue(String phone) {
        Instant now = Instant.now();
        return Jwts.builder()
                .issuer(issuer)
                .subject(phone)
                .audience().add(AUDIENCE_GUEST).and()
                .id(UUID.randomUUID().toString())
                .claim(CLAIM_TYPE, TYPE_GUEST_ORDER)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(TTL)))
                .signWith(key)
                .compact();
    }

    public long ttlSeconds() {
        return TTL.toSeconds();
    }

    /**
     * 토큰을 확인하고 인증된 휴대폰번호를 돌려준다.
     *
     * @throws BusinessException 없거나, 만료됐거나, 비회원 토큰이 아니면
     *                           {@code GUEST_VERIFICATION_REQUIRED}. 사유를 나누지 않는다 —
     *                           화면이 할 일은 어느 쪽이든 "다시 인증받기" 하나다
     */
    public String parse(String token) {
        if (token == null || token.isBlank()) {
            throw new BusinessException(ErrorCode.GUEST_VERIFICATION_REQUIRED);
        }
        Claims claims;
        try {
            claims = Jwts.parser()
                    .verifyWith(key)
                    .requireIssuer(issuer)
                    .build()
                    .parseSignedClaims(token.trim())
                    .getPayload();
        } catch (JwtException | IllegalArgumentException e) {
            log.debug("[JWT] 비회원 토큰 검증 실패: {}", e.getMessage());
            throw new BusinessException(ErrorCode.GUEST_VERIFICATION_REQUIRED);
        }
        Set<String> audience = claims.getAudience();
        String subject = claims.getSubject();
        if (audience == null || !audience.contains(AUDIENCE_GUEST)
                || !TYPE_GUEST_ORDER.equals(claims.get(CLAIM_TYPE, String.class))
                || subject == null || subject.isBlank()) {
            throw new BusinessException(ErrorCode.GUEST_VERIFICATION_REQUIRED);
        }
        return subject;
    }
}
