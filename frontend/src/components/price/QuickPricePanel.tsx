import Link from 'next/link';

import type { MetalRow } from '@/components/price/metalRows';
import {
  directionOf,
  METAL_QUOTE_LABEL,
  QUOTE_UNIT_LABEL,
  type MarketPrice,
} from '@/types/price';
import { formatDeltaWithPercent, formatKrw, PRICE_INQUIRY_LABEL } from '@/utils/format';
import styles from './QuickPricePanel.module.css';

interface Props {
  /** 금속별 시세. 조회에 실패했으면 null — 표 대신 안내 문구를 그린다 */
  rows: MetalRow[] | null;
  /** 표에 실린 값 중 가장 최근 기준시각(이미 포맷된 글자). 없으면 null */
  quotedAt: string | null;
}

const ARROW = { UP: '▲', DOWN: '▼', FLAT: '' } as const;

/**
 * 배너 옆에 서는 작은 시세판.
 *
 * <h2>왜 따로 있는가</h2>
 * 메인에 들어오자마자 <b>배너와 시세가 한 화면에</b> 보여야 한다는 요청이다 (2026-12).
 * 아래의 큰 시세판({@code MarketPriceBoard})은 그래프와 카드까지 있어 배너 옆 칸에
 * 들어가지 않는다. 여기는 다섯 줄 — 무엇을, 살 때 얼마, 팔 때 얼마 — 만 싣는다.
 * 자세한 것은 큰 시세판과 시세 화면이 맡는다.
 *
 * <h2>서버 컴포넌트다</h2>
 * 움직이는 것이 없어서 클라이언트로 내릴 이유가 없다. 값은 초기 HTML 에 그대로 실린다.
 *
 * <h2>금액을 계산하지 않는다</h2>
 * 단가·변동 전부 서버가 준 값을 포맷만 한다 (설계서 원칙 P1). 화살표의 방향도
 * 서버가 준 변동액의 부호를 읽을 뿐이다.
 *
 * <p>⚠️ 등장 효과를 걸지 않는다. 금액이 떠오르며 나타나면 값이 방금 바뀐 것처럼 읽힌다.
 */
export function QuickPricePanel({ rows, quotedAt }: Props) {
  return (
    <section className={styles.panel} aria-labelledby="quick-price">
      <header className={styles.head}>
        <div className={styles.headText}>
          <h2 id="quick-price" className={styles.title}>
            오늘의 시세
          </h2>
          <p className={styles.meta}>{quotedAt ? `${quotedAt} 기준` : '고시 대기'}</p>
        </div>
        <Link href="/price" className={styles.more}>
          전체 시세 <span aria-hidden="true">›</span>
        </Link>
      </header>

      {rows ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className="sr-only">오늘의 시세 — 금속별 살 때와 팔 때 가격 (1돈 기준)</caption>
            <thead>
              <tr>
                <th scope="col">1돈({QUOTE_UNIT_LABEL})</th>
                <th scope="col" className={styles.num}>
                  살 때
                </th>
                <th scope="col" className={styles.num}>
                  팔 때
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.metalType}>
                  <th scope="row" className={styles.name}>
                    {METAL_QUOTE_LABEL[row.metalType]}
                  </th>
                  <PriceCell price={row.sell} strong />
                  <PriceCell price={row.buy} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.error}>
          시세 정보를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </section>
  );
}

/**
 * 금액 한 칸. 금액 앞에 오르내림 화살표만 붙인다.
 *
 * <p>변동액과 변동률까지 적으면 칸이 넘친다 — 그 숫자는 화면 낭독기와 툴팁에 남기고,
 * 눈에는 방향만 보인다. 방향을 색으로만 알리지 않도록 화살표 모양을 함께 쓴다.
 */
function PriceCell({ price, strong = false }: { price: MarketPrice | null; strong?: boolean }) {
  const available = price?.available === true && price.pricePerDon != null;
  const dir = directionOf(price?.change);
  const delta = price?.change
    ? formatDeltaWithPercent(price.change.changePerDon, price.change.changePercent)
    : null;

  return (
    <td className={`${styles.num} tabular`}>
      {available ? (
        <span className={styles.cell}>
          {delta && ARROW[dir] && (
            <span className={`${styles.arrow} ${styles[dir.toLowerCase()]}`} title={delta}>
              <span aria-hidden="true">{ARROW[dir]}</span>
              <span className="sr-only">{delta}</span>
            </span>
          )}
          <span className={strong ? styles.amountStrong : styles.amount}>
            {formatKrw(price.pricePerDon)}
          </span>
        </span>
      ) : (
        <span className={styles.inquiry}>{price?.displayText ?? PRICE_INQUIRY_LABEL}</span>
      )}
    </td>
  );
}
