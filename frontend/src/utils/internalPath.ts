/**
 * 우리 사이트 안의 경로인가.
 *
 * <p>`/` 로 시작하는 것만으로는 모자란다. 브라우저는 `//남의집` 뿐 아니라 `/\남의집` 도
 * 다른 사이트 주소로 읽는다 (역슬래시를 슬래시로 친다). 탭·줄바꿈 같은 글자는 주소를
 * 읽을 때 지워져서 `/<탭>/남의집` 이 `//남의집` 이 된다. 그래서 역슬래시와 제어문자는
 * 어디에 있든 받지 않는다.
 */
export function isInternalPath(raw: string): boolean {
  if (!raw.startsWith('/') || raw.startsWith('//')) return false;
  return !/[\\\u0000-\u001f\u007f]/.test(raw);
}
