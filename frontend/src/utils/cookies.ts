/**
 * 브라우저 쿠키 읽기·쓰기 — 쿠키 동의와 비회원 장바구니가 쓴다.
 *
 * <h2>서버에서 읽지 않는다</h2>
 * 서버 컴포넌트가 쿠키를 읽으면 그 화면은 요청마다 새로 그려야 한다(정적 렌더링이
 * 풀린다). 여기 값은 화면 한 귀퉁이(동의 띠·장바구니 개수)에만 쓰이므로 브라우저에서
 * 읽는다.
 *
 * <h2>QA 와 운영이 섞이지 않게 한다</h2>
 * QA 는 같은 도메인의 {@code /qa} 아래에서 돈다. 운영이 {@code Path=/} 로 구운 쿠키는
 * {@code /qa} 화면에도 보이므로, 경로만 나눠서는 QA 가 운영 장바구니를 읽는다(상품 번호가
 * 서로 다른 DB 다). 그래서 <b>이름에도</b> 기준 경로를 붙인다.
 */

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

const SUFFIX = BASE_PATH.replace(/[^A-Za-z0-9]/g, '');

function scoped(name: string): string {
  return SUFFIX ? `${name}_${SUFFIX}` : name;
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const key = `${scoped(name)}=`;
  for (const part of document.cookie.split('; ')) {
    if (part.startsWith(key)) {
      try {
        return decodeURIComponent(part.slice(key.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function attributes(): string {
  // Secure 는 https 에서만 붙인다 — 붙인 채로는 개발(http://localhost)에서 구워지지 않는다.
  const secure =
    typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
  return `; Path=${BASE_PATH || '/'}; SameSite=Lax${secure}`;
}

export function writeCookie(name: string, value: string, days: number): void {
  if (typeof document === 'undefined') return;
  const maxAge = Math.round(days * 24 * 60 * 60);
  document.cookie = `${scoped(name)}=${encodeURIComponent(value)}; Max-Age=${maxAge}${attributes()}`;
}

export function removeCookie(name: string): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${scoped(name)}=; Max-Age=0${attributes()}`;
}
