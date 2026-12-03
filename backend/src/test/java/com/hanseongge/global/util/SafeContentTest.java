package com.hanseongge.global.util;

import com.hanseongge.global.error.BusinessException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SafeContentTest {

    @Test
    @DisplayName("올린 사진의 키는 그대로 받는다. 비어 있으면 null 이다")
    void acceptsUploadedKeys() {
        assertThat(SafeContent.imageKeyOrNull("products/2026/10/3f2a-01.webp", "사진"))
                .isEqualTo("products/2026/10/3f2a-01.webp");
        assertThat(SafeContent.imageKeyOrNull("  ", "사진")).isNull();
        assertThat(SafeContent.imageKeyOrNull(null, "사진")).isNull();
    }

    @ParameterizedTest
    @DisplayName("바깥 주소·경로 이탈·스타일을 깨는 글자는 사진 키가 아니다")
    @ValueSource(strings = {
            "https://evil.example/a.png", "//evil.example/a.png", "/abs/a.png",
            "a/../../etc/passwd", "a.png);background:url(x", "a b.png", "data:image/png;base64,AAAA"})
    void rejectsForeignKeys(String key) {
        assertThatThrownBy(() -> SafeContent.imageKeyOrNull(key, "사진"))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("없어서는 안 되는 자리의 사진 키는 비어 있어도 거절한다")
    void requiredKey() {
        assertThatThrownBy(() -> SafeContent.imageKey("", "사진")).isInstanceOf(BusinessException.class);
    }

    @ParameterizedTest
    @DisplayName("갈 곳은 우리 화면 안의 주소나 http(s) 주소다")
    @ValueSource(strings = {"/shop?categoryId=1", "/", "https://pf.kakao.com/_abc", "http://example.com/a?b=1"})
    void acceptsLinks(String href) {
        assertThat(SafeContent.linkHrefOrNull(href, "주소")).isEqualTo(href);
    }

    @ParameterizedTest
    @DisplayName("스크립트 주소와 브라우저가 바깥으로 읽는 모양은 갈 곳이 아니다")
    @ValueSource(strings = {
            "javascript:alert(1)", "data:text/html,x", "//evil.example", "/\\evil.example",
            "https:\\\\evil.example", "/a\tb", "shop", "/a b"})
    void rejectsLinks(String href) {
        assertThatThrownBy(() -> SafeContent.linkHrefOrNull(href, "주소"))
                .isInstanceOf(BusinessException.class);
    }
}
