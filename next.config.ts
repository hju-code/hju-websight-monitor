import type { NextConfig } from "next";
import { normalizeBasePath } from "./src/config/base-path";

// 학교 34번 서버처럼 하위 경로(/websight)에 올릴 때만 빌드 시 WEBSIGHT_BASE_PATH 를 준다. 없으면 루트 배포.
const basePath = normalizeBasePath(process.env.WEBSIGHT_BASE_PATH);

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  serverExternalPackages: ["pg", "pdfjs-dist"],
  outputFileTracingIncludes: { "/api/knowledge/pdf": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"], "/api/pdf-worker": ["./node_modules/pdfjs-dist/build/pdf.worker.min.mjs"] },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin--cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ] }];
  },
};
export default nextConfig;
