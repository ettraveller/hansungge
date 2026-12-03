package com.hanseongge.domain.audit.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 사유 칸에 NUL 을 넣어 감사로그 저장만 실패시키는 길을 막는다.
 * PostgreSQL jsonb 는 NUL 을 받지 않는다.
 */
class AuditLogNulTest {

    /** JSON 안에서 NUL 이 적히는 모양 — 역슬래시, u, 0 네 개. */
    private static final String ESCAPED_NUL = "\\" + "u0000";

    private static final String NUL = String.valueOf((char) 0);

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    @DisplayName("NUL 은 지워지고 나머지 글자는 남는다")
    void stripsNul() throws Exception {
        String json = mapper.writeValueAsString(Map.of("reason", "정지" + NUL + " 사유"));
        assertThat(json).contains(ESCAPED_NUL);

        String clean = AuditLogService.withoutNul(json);

        assertThat(clean).doesNotContain(ESCAPED_NUL);
        assertThat(mapper.readTree(clean).get("reason").asText()).isEqualTo("정지 사유");
    }

    @Test
    @DisplayName("역슬래시 뒤에 적힌 글자 u0000 은 NUL 이 아니다 — 건드리지 않는다")
    void keepsLiteralText() throws Exception {
        String reason = "경로 C:" + ESCAPED_NUL + " 그리고 \"따옴표\"";
        String json = mapper.writeValueAsString(Map.of("reason", reason));

        String clean = AuditLogService.withoutNul(json);

        assertThat(clean).isEqualTo(json);
        assertThat(mapper.readTree(clean).get("reason").asText()).isEqualTo(reason);
    }

    @Test
    @DisplayName("진짜 NUL 과 글자로 적힌 것이 섞여 있어도 진짜만 지운다")
    void mixed() throws Exception {
        String json = mapper.writeValueAsString(Map.of("reason", "a" + NUL + "b" + ESCAPED_NUL + "c"));

        String clean = AuditLogService.withoutNul(json);

        assertThat(mapper.readTree(clean).get("reason").asText()).isEqualTo("ab" + ESCAPED_NUL + "c");
    }

    @Test
    @DisplayName("NUL 이 없으면 그대로다")
    void untouched() {
        assertThat(AuditLogService.withoutNul("{\"a\":\"b\"}")).isEqualTo("{\"a\":\"b\"}");
        assertThat(AuditLogService.withoutNul(null)).isNull();
    }
}
