package com.hanseongge.global.util;

import com.hanseongge.global.error.BusinessException;
import com.hanseongge.global.error.ErrorCode;

import java.util.regex.Pattern;

/**
 * 관리자가 저장하고 <b>손님 화면에 그대로 나가는 값</b>의 모양을 본다 — 사진 키와 누르면 갈 곳.
 *
 * <h2>왜 필요한가</h2>
 * 사진 키는 화면에서 {@code <img src>} 와 {@code style="background-image:url(…)"} 로 들어간다.
 * 글자 그대로 받으면 {@code https://남의서버/…} 한 줄로 우리 화면을 연 모든 사람의 접속이
 * 밖으로 나가고, {@code )} 가 섞이면 스타일이 깨져 다른 선언이 끼어든다. 관리자 화면은
 * 올린 사진의 키만 보내지만, 요청은 화면을 거치지 않고도 올 수 있다.
 *
 * <p>꾸민 배너({@code BannerContentValidator})와 상단 띠({@code TopLinkService})에는 같은
 * 검사가 이미 있다. 사진 배너·팝업·이벤트·상품 사진에는 없어서 여기로 모았다.
 */
public final class SafeContent {

    /** 업로드된 사진 키. {@code :} 와 맨 앞 {@code /} 가 막히면 외부 주소가 닫힌다. */
    private static final Pattern IMAGE_KEY = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9/_.-]*$");

    /** 바깥 주소는 http(s) 만. {@code javascript:} · {@code data:} 는 여기서 걸린다. */
    private static final Pattern EXTERNAL = Pattern.compile("^https?://[^\\s/\\\\]+\\S*$",
            Pattern.CASE_INSENSITIVE);

    /** 우리 화면 안의 주소. {@code //} 와 {@code /\} 는 브라우저가 바깥 주소로 읽는다. */
    private static final Pattern INTERNAL = Pattern.compile("^/(?![/\\\\])\\S*$");

    private static final int MAX_KEY = 300;
    private static final int MAX_HREF = 500;

    private SafeContent() {
    }

    /**
     * 사진 키. 비어 있으면 {@code null}, 모양이 아니면 거절한다.
     *
     * @param what 오류 문장에 쓸 이름 (예: "팝업 이미지")
     */
    public static String imageKeyOrNull(String raw, String what) {
        String value = raw == null ? "" : raw.trim();
        if (value.isEmpty()) {
            return null;
        }
        if (value.length() > MAX_KEY || value.contains("..") || !IMAGE_KEY.matcher(value).matches()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT,
                    what + "을(를) 다시 올려 주세요. 올린 사진만 쓸 수 있습니다.");
        }
        return value;
    }

    /** 사진 키 — 반드시 있어야 하는 자리. */
    public static String imageKey(String raw, String what) {
        String value = imageKeyOrNull(raw, what);
        if (value == null) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, what + "이(가) 없습니다.");
        }
        return value;
    }

    /**
     * 누르면 갈 곳. 비어 있으면 {@code null}.
     *
     * <p>우리 화면 안의 주소({@code /shop?…})이거나 {@code https://} 로 시작하는 바깥 주소만
     * 받는다. 역슬래시와 제어문자는 어디에 있든 받지 않는다 — 브라우저가 역슬래시를
     * 슬래시로 읽고 제어문자를 지워서, 검사를 통과한 값이 다른 주소가 된다.
     */
    public static String linkHrefOrNull(String raw, String what) {
        String value = raw == null ? "" : raw.trim();
        if (value.isEmpty()) {
            return null;
        }
        boolean shaped = EXTERNAL.matcher(value).matches() || INTERNAL.matcher(value).matches();
        if (value.length() > MAX_HREF || !shaped || value.indexOf('\\') >= 0
                || value.chars().anyMatch(Character::isISOControl)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT,
                    what + "은(는) / 또는 https:// 로 시작하는 주소여야 합니다.");
        }
        return value;
    }
}
