'use client';

import Link from 'next/link';
import { useSyncExternalStore, type ReactNode } from 'react';

const never = () => () => {};

/**
 * 관리자 화면의 미리보기 창(iframe) 안에서만 내용을 그린다.
 *
 * <h2>왜 필요한가</h2>
 * 미리보기는 저장하지 않은 값을 <b>주소</b>로 받는다 — 전화번호·상호·사업자번호·상단 링크까지.
 * 그 주소를 그냥 열어도 그려 주면, 누구나 우리 도메인에 가짜 전화번호가 박힌 쇼핑몰 화면을
 * 만들어 링크로 돌릴 수 있다. 주소창에는 진짜 우리 주소가 찍힌다.
 *
 * <p>창 안에서만 그리면 그 길이 닫힌다. 이 경로는 <b>같은 사이트의 화면만</b> 창에 담을 수
 * 있어서({@code X-Frame-Options: SAMEORIGIN}, next.config.ts), 남의 사이트가 창에 담아
 * 보여 줄 수도 없다. 남는 것은 관리자 화면의 미리보기뿐이다.
 *
 * <p>서버가 그릴 때는 창 안인지 알 수 없어 아무것도 그리지 않는다. 브라우저에서 확인한 뒤
 * 그린다.
 */
export function FrameOnly({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(never, () => true, () => false);
  const framed = useSyncExternalStore(never, () => window.self !== window.top, () => false);

  if (!mounted) return null;
  if (framed) return <>{children}</>;

  return (
    <main id="main" style={{ padding: '96px 24px', textAlign: 'center' }}>
      <p style={{ marginBottom: 16 }}>관리자 화면에서만 열리는 미리보기입니다.</p>
      <Link href="/">한성금거래소 메인으로</Link>
    </main>
  );
}
