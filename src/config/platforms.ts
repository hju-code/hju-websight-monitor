/**
 * Admin platform checkboxes — aligned with websight-platform-expansion.md
 *
 * Active: naver_web, daum_web, youtube (may enable)
 * Conditional: instagram (hashtag-only), x (paid access)
 * Not recommended: tiktok, facebook — hard to access data for ops
 *
 * Checked → periodic collect target. Auto-post: never. School: 혜전대학교.
 */

export type PlatformKind = "search_web" | "social";

/** Admin UI / policy tier from platform expansion research */
export type PlatformTier = "active" | "conditional" | "not_recommended";

export interface PlatformOption {
  id: string;
  label: string;
  kind: PlatformKind;
  tier: PlatformTier;
  /** Default checked in settings UI */
  defaultEnabled: boolean;
  /** Short limitation / reason shown next to checkbox */
  restrictionLabel: string;
  notes?: string;
}

/** Platforms with a working collector; only these can be checked and saved in settings. */
export const COLLECTABLE_PLATFORM_IDS: readonly string[] = ["naver_web", "daum_web", "google_web", "youtube"];

export const PLATFORM_CATALOG: PlatformOption[] = [
  {
    id: "naver_web",
    label: "네이버 웹",
    kind: "search_web",
    tier: "active",
    defaultEnabled: true,
    restrictionLabel: "활성",
    notes: "P1 SERP Collector",
  },
  {
    id: "daum_web",
    label: "다음 웹",
    kind: "search_web",
    tier: "active",
    defaultEnabled: true,
    restrictionLabel: "활성",
    notes: "P1 SERP Collector",
  },
  {
    id: "google_web",
    label: "구글 웹 (Search Console)",
    kind: "search_web",
    tier: "active",
    defaultEnabled: false,
    restrictionLabel: "활성 · Search Console 연결 필요",
    notes: "hj.ac.kr의 최근 28일 구글 평균 노출 순위(구글 공식 데이터, 3일 지연)",
  },
  {
    id: "youtube",
    label: "YouTube",
    kind: "social",
    tier: "active",
    defaultEnabled: false,
    restrictionLabel: "활성 · YOUTUBE_API_KEY 필요",
    notes: "영상 검색 상위 50개에서 혜전대 관련 영상 순위 · 키워드당 100 할당량",
  },
  {
    id: "instagram",
    label: "Instagram",
    kind: "social",
    tier: "conditional",
    defaultEnabled: false,
    restrictionLabel: "조건부 — 해시태그 한정",
    notes: "키워드 검색량 API 없음 · Hashtag Search만",
  },
  {
    id: "x",
    label: "X (Twitter)",
    kind: "social",
    tier: "conditional",
    defaultEnabled: false,
    restrictionLabel: "조건부 — 유료 접근",
    notes: "counts/search 가능하나 신규 무료 읽기 사실상 없음",
  },
  {
    id: "tiktok",
    label: "TikTok",
    kind: "social",
    tier: "not_recommended",
    defaultEnabled: false,
    restrictionLabel: "비권장 — 운영 목적 데이터 접근 어려움",
    notes: "Research API 학술 성격 · 운영 배치 비적합",
  },
  {
    id: "facebook",
    label: "Facebook",
    kind: "social",
    tier: "not_recommended",
    defaultEnabled: false,
    restrictionLabel: "비권장 — 운영 목적 데이터 접근 어려움",
    notes: "공개 포스트 키워드 검색 없음",
  },
];

export const PLATFORM_EXPANSION_DOC =
  "/cursor/stores/self/docs/websight-platform-expansion.md";

export const PLATFORM_CATALOG_NOTE =
  "선택한 검색 플랫폼만 수집합니다. 지식iN 답변은 자동 게시하지 않습니다.";

export type EnabledPlatformsSetting = {
  enabled: string[];
  updatedAt?: string;
};

export function defaultEnabledPlatforms(): EnabledPlatformsSetting {
  return {
    enabled: PLATFORM_CATALOG.filter((p) => p.defaultEnabled).map((p) => p.id),
    updatedAt: undefined,
  };
}

export const ENABLED_PLATFORMS_KEY = "enabled_platforms";

export function platformsByTier(tier: PlatformTier): PlatformOption[] {
  return PLATFORM_CATALOG.filter((p) => p.tier === tier);
}
