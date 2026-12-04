'use client';

import { HERO_LIMITS, type HeroDesign } from '@/api/siteDesign';
import admin from '../admin.module.css';
import styles from './HeroFields.module.css';

/**
 * 배너 자리 — 시세를 함께 보일지, 배너를 얼마나 크게 걸지.
 *
 * <h2>왜 「구성」 탭에 있는가</h2>
 * 「배너」 탭은 <b>무엇을 거는지</b>(사진·문구)를 고친다. 여기는 그 자리가 메인에서
 * 얼마를 차지하는지다 — 구역의 차례·내걸기와 같은 종류의 결정이고, 같은 「저장」으로
 * 한 덩어리로 저장된다.
 *
 * <h2>높이를 숫자로 적지 않고 끌어서 고른다</h2>
 * 몇 px 이 좋은지는 숫자로는 알 수 없고 옆 미리보기를 봐야 안다. 끄는 대로 미리보기가
 * 따라오므로(손을 멈춘 뒤 한 번) 눈으로 맞추면 된다. 범위 밖의 값은 서버가 받지 않는다.
 */
export function HeroFields({
  hero,
  disabled,
  onChange,
}: {
  hero: HeroDesign;
  disabled: boolean;
  onChange: (next: HeroDesign) => void;
}) {
  return (
    <div className={admin.sectionRow}>
      <div className={admin.sectionRowHead}>
        <div className={admin.sectionRowName}>
          <strong>배너 자리</strong>
          <span className={admin.hint}>
            메인 맨 위. 배너와 오늘의 시세가 한 화면에 같이 보이게 한다
          </span>
        </div>
        <label className={admin.sectionToggle}>
          <input
            type="checkbox"
            checked={hero.withPrice}
            disabled={disabled}
            onChange={(e) => onChange({ ...hero, withPrice: e.target.checked })}
          />
          배너 옆에 시세 함께 보기
        </label>
      </div>

      <div className={styles.sliders}>
        <HeightSlider
          label="배너 높이 (PC)"
          value={hero.height}
          limit={HERO_LIMITS.height}
          disabled={disabled}
          onChange={(height) => onChange({ ...hero, height })}
        />
        <HeightSlider
          label="배너 높이 (휴대폰)"
          value={hero.mobileHeight}
          limit={HERO_LIMITS.mobileHeight}
          disabled={disabled}
          onChange={(mobileHeight) => onChange({ ...hero, mobileHeight })}
        />
      </div>

      <p className={admin.hint}>
        {hero.withPrice
          ? 'PC 는 왼쪽에 시세, 오른쪽에 배너가 같은 높이로 선다. 휴대폰은 배너 바로 아래에 시세가 붙는다.'
          : '배너 혼자 화면 폭을 다 쓴다. 사진 배너는 사진 비율을 따르다가 이 높이에서 멈춘다.'}{' '}
        사진 배너는 자리에 맞춰 가장자리가 잘릴 수 있다 — 옆 미리보기에서 PC·휴대폰을 번갈아
        확인한다. 휴대폰 높이가 280px 보다 낮으면 휴대폰용(세로) 사진 대신 홈페이지용(가로)
        사진을 쓴다.
      </p>
    </div>
  );
}

function HeightSlider({
  label,
  value,
  limit,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  limit: { min: number; max: number; fallback: number };
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className={styles.slider}>
      <label className={styles.slider}>
        <span className={styles.sliderHead}>
          <span>{label}</span>
          <output className={styles.sliderValue}>{value}px</output>
        </span>
        <input
          type="range"
          min={limit.min}
          max={limit.max}
          step={HERO_LIMITS.step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </label>
      {/* 되돌리기 단추는 label 밖에 둔다 — 안에 두면 누를 때 막대까지 같이 눌린다. */}
      <div className={styles.sliderScale}>
        <span aria-hidden="true">{limit.min}</span>
        <button
          type="button"
          className={styles.sliderReset}
          aria-label={`${label} 기본값 ${limit.fallback}px 로`}
          disabled={disabled || value === limit.fallback}
          onClick={() => onChange(limit.fallback)}
        >
          기본 {limit.fallback}
        </button>
        <span aria-hidden="true">{limit.max}</span>
      </div>
    </div>
  );
}
