/**
 * 하위 경로 배포(예: https://invite.hj.ac.kr/websight) 지원.
 * 빌드 때 WEBSIGHT_BASE_PATH 로 정하고 next.config 가 NEXT_PUBLIC_BASE_PATH 로 브라우저 코드에도 넣는다.
 * Next 의 <Link>, router.push, redirect() 는 basePath 를 자동으로 붙이지만
 * fetch("/api/..."), 일반 <a href>, next/image 의 src, NextResponse.redirect 는 직접 붙여야 한다.
 * 값이 없으면(Vercel 등 루트 배포) 아무것도 바꾸지 않는다.
 */
export const BASE_PATH = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

export function normalizeBasePath(raw: string | undefined): string {
  const value = (raw ?? "").trim().replace(/\/+$/, "");
  if (!value) return "";
  return value.startsWith("/") ? value : `/${value}`;
}

export function withBase(path: string): string {
  return path.startsWith("/") ? BASE_PATH + path : path;
}
