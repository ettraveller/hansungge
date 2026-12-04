import type { ReactNode } from 'react';

/**
 * 카테고리 아이콘 — 화면에 들어 있는 선 그림 한 벌.
 *
 * <h2>왜 사진을 올리게 하지 않았는가</h2>
 * 아이콘은 손을 올리면 <b>색이 바뀌어야</b> 한다 (버건디). 올린 그림 파일은 색을 바꿀 수
 * 없어서, 색마다 한 장씩 올리게 해야 한다. 선 그림을 {@code currentColor} 로 그려 두면
 * 글자색을 따라가므로 「화면 꾸미기」에서 강조색을 바꿔도 같이 바뀐다.
 *
 * <p>관리자 「카테고리」에서 이름으로 고른다. 서버에는 이름만 저장된다.
 */
export interface CategoryIconDef {
  name: string;
  label: string;
  body: ReactNode;
}

export const CATEGORY_ICONS: CategoryIconDef[] = [
  {
    name: 'all',
    label: '전체',
    body: (
      <>
        <rect x="5" y="5" width="9" height="9" rx="1.5" />
        <rect x="18" y="5" width="9" height="9" rx="1.5" />
        <rect x="5" y="18" width="9" height="9" rx="1.5" />
        <rect x="18" y="18" width="9" height="9" rx="1.5" />
      </>
    ),
  },
  {
    name: 'bar',
    label: '골드바',
    body: (
      <>
        <path d="M9 12h14l4 10H5z" />
        <path d="M12 12l-1.5 10M20 12l1.5 10" />
        <path d="M11 8.5h10" />
      </>
    ),
  },
  {
    name: 'bars',
    label: '바 묶음',
    body: (
      <>
        <path d="M11 7h10l2.5 7h-15z" />
        <path d="M5 17h10l2.5 8h-15z" />
        <path d="M17.5 17H27l2 8H18" />
      </>
    ),
  },
  {
    name: 'coin',
    label: '주화·메달',
    body: (
      <>
        <circle cx="16" cy="16" r="10.5" />
        <circle cx="16" cy="16" r="6.5" />
        <path d="M16 12.5v7M13.5 14.5h5M13.5 17.5h5" />
      </>
    ),
  },
  {
    name: 'ring',
    label: '반지',
    body: (
      <>
        <circle cx="16" cy="19.5" r="7.5" />
        <path d="M12.5 8.5l3.5-3.5 3.5 3.5-3.5 3.5z" />
      </>
    ),
  },
  {
    name: 'necklace',
    label: '목걸이',
    body: (
      <>
        <path d="M7 5c0 9 4 14 9 14s9-5 9-14" />
        <path d="M16 19l3 4-3 4-3-4z" />
      </>
    ),
  },
  {
    name: 'bracelet',
    label: '팔찌',
    body: (
      <>
        <ellipse cx="16" cy="16" rx="11" ry="7.5" />
        <ellipse cx="16" cy="16" rx="7" ry="4" />
        <circle cx="16" cy="23.5" r="1.4" />
      </>
    ),
  },
  {
    name: 'earring',
    label: '귀걸이',
    body: (
      <>
        <path d="M11 5v5M21 5v5" />
        <circle cx="11" cy="14" r="4" />
        <circle cx="21" cy="14" r="4" />
        <path d="M11 18v3l-2 5h4l-2-5M21 18v3l-2 5h4l-2-5" />
      </>
    ),
  },
  {
    name: 'gem',
    label: '보석·주얼리',
    body: (
      <>
        <path d="M10 6h12l6 7-12 14L4 13z" />
        <path d="M4 13h24M10 6l6 21M22 6l-6 21M16 6l-6 7M16 6l6 7" />
      </>
    ),
  },
  {
    name: 'gift',
    label: '선물',
    body: (
      <>
        <rect x="5" y="13" width="22" height="14" rx="1.5" />
        <rect x="3.5" y="9" width="25" height="4" rx="1" />
        <path d="M16 9v18" />
        <path d="M16 9c-2-5-8-5-7-1.5.6 1.5 3 1.5 7 1.5zM16 9c2-5 8-5 7-1.5-.6 1.5-3 1.5-7 1.5z" />
      </>
    ),
  },
  {
    name: 'baby',
    label: '돌·백일',
    body: (
      <>
        <circle cx="16" cy="17" r="9.5" />
        <path d="M12.5 15.5v.5M19.5 15.5v.5" />
        <path d="M12.5 20.5c1 1.300 2.200 2 3.5 2s2.5-.7 3.5-2" />
        <path d="M14 7.5c.5-2 3.5-2.5 4.5-.5" />
      </>
    ),
  },
  {
    name: 'trophy',
    label: '기념품·상패',
    body: (
      <>
        <path d="M10 5h12v7a6 6 0 01-12 0z" />
        <path d="M10 7H6c0 4 1.5 6 4.5 6.5M22 7h4c0 4-1.5 6-4.5 6.5" />
        <path d="M16 18v5M11 27h10M12.5 23h7" />
      </>
    ),
  },
  {
    name: 'key',
    label: '행운의 열쇠',
    body: (
      <>
        <circle cx="10.5" cy="16" r="5.5" />
        <path d="M16 16h12M23 16v4M27 16v3" />
      </>
    ),
  },
  {
    name: 'silver',
    label: '실버',
    body: (
      <>
        <path d="M6 20l3-9h14l3 9z" />
        <path d="M4.5 20h23v4h-23z" />
        <path d="M13 15.5h6" />
      </>
    ),
  },
  {
    name: 'watch',
    label: '시계',
    body: (
      <>
        <circle cx="16" cy="16" r="7.5" />
        <path d="M12.5 9l1-5h5l1 5M12.5 23l1 5h5l1-5" />
        <path d="M16 12.5V16l2.5 1.5" />
      </>
    ),
  },
  {
    name: 'box',
    label: '기타·세트',
    body: (
      <>
        <path d="M5 11l11-5 11 5v11l-11 5-11-5z" />
        <path d="M5 11l11 5 11-5M16 16v11" />
      </>
    ),
  },
];

const BY_NAME = new Map(CATEGORY_ICONS.map((icon) => [icon.name, icon]));

/** 모르는 이름이거나 비어 있을 때 그리는 것. */
const FALLBACK = 'box';

export function CategoryIcon({
  name,
  size = 34,
  className,
}: {
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const icon = BY_NAME.get(name ?? '') ?? BY_NAME.get(FALLBACK)!;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icon.body}
    </svg>
  );
}
