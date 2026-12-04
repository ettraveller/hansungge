package com.hanseongge.domain.design.dto;

import java.util.List;
import java.util.Map;

/**
 * 손님 화면의 겉모습 — 메인 구역의 차례와 구역별 색, 그리고 맨 위 배너 자리의 크기.
 *
 * <p>{@code sections} 는 메인에 쌓이는 차례 그대로다. 배너는 여기 없다 — 언제나 맨 위이고
 * 따로 관리한다(메인 배너). {@code colors} 는 「자리 이름 → #rrggbb」 이고, 빈 값은
 * "고르지 않았다 = 기본색"이다. {@code hero} 는 배너 <b>자리</b>의 모양이다 — 무엇을
 * 거는지는 메인 배너가, 얼마나 크게 거는지는 여기가 맡는다.
 */
public record SiteDesign(List<Section> sections, Map<String, String> colors, Hero hero) {

    /**
     * 메인의 한 구역.
     *
     * @param key   어느 구역인가 ({@code SiteDesignService.SECTION_KEYS})
     * @param on    내걸었는가
     * @param title 제목. 비우면 그 구역의 기본 제목
     * @param desc  제목 아래 한 줄. 비우면 기본 문구
     */
    public record Section(String key, boolean on, String title, String desc) {}

    /**
     * 맨 위 배너 자리.
     *
     * <p>칸이 전부 상자형(Boolean·Integer)인 이유 — 이 칸이 생기기 전에 저장된 설정에는
     * {@code hero} 가 없다. 기본형이면 빠진 값이 false·0 으로 읽혀서 "시세를 껐다",
     * "높이 0" 과 구분되지 않는다. null 로 읽고 기본값으로 채운다.
     *
     * @param withPrice    배너 옆(휴대폰은 바로 아래)에 오늘의 시세를 함께 보이는가
     * @param height       PC 에서의 배너 높이(px)
     * @param mobileHeight 휴대폰에서의 배너 높이(px)
     */
    public record Hero(Boolean withPrice, Integer height, Integer mobileHeight) {}
}
