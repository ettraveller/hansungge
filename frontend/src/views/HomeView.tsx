import type { Loaded } from '@/api/server';
import { BoardList, type BoardPost } from '@/components/home/BoardList';
import { HeroSlider } from '@/components/home/HeroSlider';
import type { HeroBanner } from '@/api/banners';
import { DEFAULT_DESIGN, SECTION_META, type SiteDesign } from '@/api/siteDesign';
import { mediaUrl } from '@/utils/media';
import { ProductTabs, type CategoryProducts } from '@/components/home/ProductTabs';
import { StoreLocator } from '@/components/home/StoreLocator';
import { MarketPriceBoard } from '@/components/price/MarketPriceBoard';
import { toMetalRows } from '@/components/price/metalRows';
import { QuickPricePanel } from '@/components/price/QuickPricePanel';
import { Reveal } from '@/components/ui/Reveal';
import { SectionHead } from '@/components/ui/SectionHead';
import { REGIONS } from '@/data/branches';
import type { PageResponse } from '@/types/api';
import type { NoticeSummary } from '@/types/board';
import type { MarketPrice, MetalType, PriceHistoryPoint } from '@/types/price';
import { formatBoardDate, formatDateTime } from '@/utils/format';
import { HERO_SLIDES } from './home-content';
import styles from './HomeView.module.css';

interface Props {
  prices: Loaded<MarketPrice[]>;
  histories: Partial<Record<MetalType, PriceHistoryPoint[]>>;
  groups: CategoryProducts[];
  notices: Loaded<PageResponse<NoticeSummary>>;
  /** 관리자가 올린 메인 배너. 비어 있으면 화면이 기본 배너를 쓴다 */
  banners: HeroBanner[];
  /** 구역의 차례·제목. 없으면 기본 차례다 */
  design?: SiteDesign;
}

/**
 * 메인 화면.
 *
 * <pre>
 * 히어로 배너 │ 작은 시세판  (한 화면에 같이 — 휴대폰은 위아래)
 * 오늘의 고시 시세  ★ 이 화면의 주인공
 * 신뢰 스트립
 * 시세 연동 상품
 * 전국 지점 안내
 * 뉴스센터 · 공지사항
 * </pre>
 *
 * <h2>시세가 맨 앞인 이유</h2>
 * 이 시스템의 강점은 시세가 상품 가격을 실시간으로 결정한다는 것이다. 그 구조가 화면에
 * 드러나지 않으면 다른 쇼핑몰과 구분되지 않는다. 배너 아래 첫 섹션이 시세표이고,
 * 이 페이지에서 <b>가장 큰 글자가 시세</b>다.
 *
 * <h2>서버 컴포넌트다</h2>
 * 시세·상품·지점 주소가 초기 HTML 에 실려 나간다 — 이 프로젝트가 Next.js 를 고른
 * 첫 번째 이유가 SEO 다. 호버로 그래프를 바꾸는 시세 보드만 클라이언트 컴포넌트이고,
 * 그 값도 전부 여기서 props 로 넘긴다.
 *
 * <h2>백엔드가 내려가도 페이지는 뜬다</h2>
 * 실패한 영역만 안내 문구로 바뀐다.
 */
export function HomeView({ prices, histories, groups, notices, banners, design }: Props) {
  const rows = toMetalRows(prices.data ?? [], histories);
  const quotedAt = latestQuotedAt(prices.data);

  const hero = (design ?? DEFAULT_DESIGN).hero;

  /* 관리자가 올린 배너가 있으면 그것만 나간다. 없을 때만 기본 배너로 돌아간다 —
     비워 두면 메인 맨 위가 통째로 사라진다. */
  const slider = (
    <HeroSlider
      slides={HERO_SLIDES}
      size={{ height: hero.height, mobileHeight: hero.mobileHeight, beside: hero.withPrice }}
      banners={banners.map((b) => ({
        id: b.id,
        // 꾸민 배너는 내용을 그대로 넘긴다. 사진 자리를 비워 두면 슬라이더가
        // 배경을 그리지 않고 BannerDesign 이 그 자리를 맡는다.
        design: b.kind === 'DESIGN' ? b.content : null,
        image: mediaUrl(b.imageKey),
        mobileImage: mediaUrl(b.mobileImageKey),
        href: b.linkHref,
        alt: b.altText,
      }))}
    />
  );

  return (
    <>
      {/*
        배너와 시세를 한 화면에 (화면 꾸미기 › 구성 › 배너 자리).

        PC 는 왼쪽에 작은 시세판, 오른쪽에 배너가 같은 키로 선다. 휴대폰은 낮춘 배너
        바로 아래에 시세판이 붙는다. DOM 차례는 배너 → 시세판이다 — 휴대폰의 차례가
        그대로이고, PC 의 좌우는 CSS 가 자리를 바꾼다.

        끄면 배너 혼자 화면 폭을 다 쓴다. 아래의 큰 시세판은 어느 쪽이든 그대로다.
      */}
      {hero.withPrice ? (
        <div
          className={styles.heroRow}
          style={{ '--hero-h': `${hero.height}px` } as React.CSSProperties}
        >
          <div className={styles.heroBanner}>{slider}</div>
          <div className={styles.heroPrice}>
            <QuickPricePanel rows={prices.data ? rows : null} quotedAt={quotedAt} />
          </div>
        </div>
      ) : (
        slider
      )}

      {/* 구역은 관리자가 정한 차례로 쌓인다 (화면 꾸미기 › 구성). 끈 구역은 그리지 않는다. */}
      {(design ?? DEFAULT_DESIGN).sections
        .filter((section) => section.on)
        .map((text) => {
          const meta = SECTION_META[text.key];
          switch (text.key) {
            case 'PRICE':
              /*
                ⚠️ 시세에는 등장 효과를 걸지 않는다.

                이 화면의 주인공이고, <b>금액이 떠오르며 나타나면 값이 방금 바뀐
                것처럼</b> 읽힌다 — 시세를 보러 온 사람에게 그 한 순간의 착각이 제일
                나쁘다. 돈이 적힌 자리는 처음부터 거기 있어야 한다.
              */
              return (
              <div key="PRICE" className={styles.priceSection} id="quote">
                {prices.data ? (
                  <MarketPriceBoard rows={rows} quotedAt={quotedAt} title={text.title || undefined} />
                ) : (
                  <p className={styles.loadError}>
                    시세 정보를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.
                  </p>
                )}
              </div>
              );
            case 'PRODUCTS':
              return (
              <section key="PRODUCTS" className={styles.section} id="products">
                <div className="wrap">
                  <SectionHead
                    title={text.title || meta.title}
                    desc={text.desc || meta.desc || undefined}
                    moreHref="/shop"
                    moreLabel="전체 보기"
                  />
                  {/* 여기는 Reveal 로 싸지 않는다 — 카드가 저마다 차례로 올라온다
                      (ProductTabs). 겹쳐 싸면 같은 움직임이 두 번 돈다. */}
                  <ProductTabs groups={groups} />
                </div>
              </section>
              );
            case 'STORES':
              return (
              <section key="STORES" className={styles.sectionTinted}>
                <div className="wrap">
                  <SectionHead
                    title={text.title || meta.title}
                    desc={text.desc || meta.desc || undefined}
                    moreHref="/store"
                    moreLabel="전체 지점 보기"
                  />
                  <Reveal rise="lg" delay={120}>
                    <StoreLocator regions={REGIONS} />
                  </Reveal>
                </div>
              </section>
              );
            case 'NOTICES':
              return (
              <section key="NOTICES" className={styles.section}>
                <div className={`wrap ${styles.boards}`}>
                  <Reveal>
                    <BoardList
                      title={text.title || meta.title}
                      moreHref="/notice"
                      basePath="/notice"
                      posts={toBoardPosts(notices.data?.content)}
                    />
                  </Reveal>
                </div>
              </section>
              );
            default:
              return null;
          }
        })}
    </>
  );
}

/** 최근 며칠 안에 올라온 글에 NEW 를 붙일지. */
const FRESH_DAYS = 7;

/**
 * 공지 응답 → 메인 위젯이 쓰는 모양.
 *
 * <p>{@code BoardPost.date} 는 <b>이미 포맷된 문자열</b>이다 — 위젯은 표시만 하고
 * 날짜를 해석하지 않는다. 조회 실패(백엔드 다운)면 빈 배열이 가고, 위젯이 "등록된 글이
 * 없습니다"를 그린다. 메인 전체가 죽는 것보다 낫다.
 */
function toBoardPosts(notices: NoticeSummary[] | undefined): BoardPost[] {
  if (!notices) return [];

  const freshLine = Date.now() - FRESH_DAYS * 24 * 60 * 60 * 1000;

  return notices.map((notice) => ({
    id: notice.id,
    title: notice.title,
    date: formatBoardDate(notice.createdAt),
    fresh: new Date(notice.createdAt).getTime() >= freshLine,
  }));
}

/** 표에 실린 시세 중 가장 최근 기준시각. 없으면 null. */
function latestQuotedAt(prices: MarketPrice[] | null): string | null {
  if (!prices) return null;
  const times = prices
    .filter((p) => p.available && p.effectiveFrom)
    .map((p) => p.effectiveFrom as string)
    .sort();
  return times.length > 0 ? formatDateTime(times[times.length - 1]) : null;
}
