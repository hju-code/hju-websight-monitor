/**
 * Browsers send Origin or Fetch Metadata for cross-site state-changing requests.
 * Behind a reverse proxy (학교 34번 서버의 nginx) request.url is the internal address
 * (http://127.0.0.1:3040), so the public origin is rebuilt from X-Forwarded-Proto/Host,
 * which the proxy overwrites on every request.
 */
export function isSafeMutation(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const supplied = new URL(origin).origin;
    return allowedOrigins(request).includes(supplied);
  } catch { return false; }
}

function allowedOrigins(request: Request): string[] {
  const own = new URL(request.url);
  const origins = [own.origin];
  const host = firstValue(request.headers.get("x-forwarded-host"));
  if (host) {
    const proto = firstValue(request.headers.get("x-forwarded-proto")) || own.protocol.replace(":", "");
    if (proto === "http" || proto === "https") {
      try { origins.push(new URL(`${proto}://${host}`).origin); } catch { /* ignore malformed header */ }
    }
  }
  return origins;
}

function firstValue(value: string | null): string {
  return (value ?? "").split(",")[0].trim();
}
