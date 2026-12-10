import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { CollectRequest, CollectResult, Collector } from "./types";

/**
 * Google Search Console — Search Analytics API (official, free).
 * Reports the school's own site: average position and impressions per search query in Google.
 * It cannot see other sites, so it adds a "google / web" row for each keyword, not a university comparison.
 *
 * Env:
 *   GOOGLE_SC_SITE_URL          Search Console property, e.g. "sc-domain:hj.ac.kr" or "https://www.hj.ac.kr/"
 *   GOOGLE_SC_CREDENTIALS_FILE  path to the service account JSON key (preferred on the server), or
 *   GOOGLE_SC_CREDENTIALS       the JSON key itself
 * The service account's email must be added as a user (restricted is enough) on that property.
 */
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
/** Search Console data arrives about three days late; the window is the 28 days ending then. */
export const GOOGLE_WINDOW_DAYS = 28;
export const GOOGLE_DELAY_DAYS = 3;

interface ServiceAccount { client_email: string; private_key: string; token_uri?: string }

/** Last GOOGLE_WINDOW_DAYS days ending GOOGLE_DELAY_DAYS days before `now`, as Korean calendar dates. */
export function searchConsoleWindow(now: Date): { start: string; end: string } {
  const day = 24 * 60 * 60 * 1000; const korea = now.getTime() + 9 * 60 * 60 * 1000;
  const end = new Date(korea - GOOGLE_DELAY_DAYS * day);
  const start = new Date(end.getTime() - (GOOGLE_WINDOW_DAYS - 1) * day);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

/** The site's own address, used as the matched URL so the school matcher recognises the hit. */
export function siteHomeUrl(siteUrl: string): string {
  return siteUrl.startsWith("sc-domain:") ? `https://www.${siteUrl.slice("sc-domain:".length)}/` : siteUrl;
}

const b64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

export class GoogleSearchConsoleCollector implements Collector {
  readonly id = "google-search-console";
  private token: { value: string; expires: number } | null = null;
  constructor(private readonly fetcher: typeof fetch = fetch, private readonly now: () => Date = () => new Date()) {}

  supports(engine: CollectRequest["engine"], tab: CollectRequest["tab"]): boolean {
    return engine === "google" && tab === "web";
  }

  private async credentials(): Promise<ServiceAccount | null> {
    const file = process.env.GOOGLE_SC_CREDENTIALS_FILE?.trim();
    const raw = file ? await readFile(file, "utf8") : process.env.GOOGLE_SC_CREDENTIALS?.trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.client_email || !parsed.private_key) throw new Error("Search Console service account key is missing client_email or private_key");
    return { client_email: parsed.client_email, private_key: parsed.private_key, token_uri: parsed.token_uri };
  }

  /** OAuth access token from a signed service-account JWT, reused until shortly before it expires. */
  private async accessToken(account: ServiceAccount): Promise<string> {
    const nowSec = Math.floor(this.now().getTime() / 1000);
    if (this.token && this.token.expires - 60 > nowSec) return this.token.value;
    const tokenUri = account.token_uri || "https://oauth2.googleapis.com/token";
    const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: tokenUri, iat: nowSec, exp: nowSec + 3600 }))}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url");
    const res = await this.fetcher(tokenUri, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    });
    const body = await res.json() as { access_token?: string; expires_in?: number };
    if (!res.ok || !body.access_token) throw new Error(`Google token HTTP ${res.status}`);
    this.token = { value: body.access_token, expires: nowSec + (body.expires_in ?? 3600) };
    return body.access_token;
  }

  async collect(req: CollectRequest): Promise<CollectResult> {
    const fetchedAt = this.now().toISOString();
    const meta = (requestCount: number, notes?: string[]) => ({ requestCount, provider: "google-search-console", fetchedAt, notes });
    const siteUrl = process.env.GOOGLE_SC_SITE_URL?.trim();
    try {
      const account = await this.credentials();
      if (!siteUrl || !account) return { ok: false, hits: [], scanned: 0, status: "error", errorMessage: "GOOGLE_SC_SITE_URL and a service account key are required", meta: meta(0) };
      const token = await this.accessToken(account);
      const { start, end } = searchConsoleWindow(this.now());
      const res = await this.fetcher(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ startDate: start, endDate: end, type: "web", dimensions: ["query"], rowLimit: 1, dimensionFilterGroups: [{ filters: [{ dimension: "query", operator: "equals", expression: req.keyword.toLowerCase() }] }] }),
      });
      const body = await res.json() as { rows?: { position?: number; impressions?: number }[]; error?: { status?: string } };
      if (!res.ok) return { ok: false, hits: [], scanned: 0, status: res.status === 429 ? "quota" : "error", errorMessage: `Search Console HTTP ${res.status}${body.error?.status ? ` ${body.error.status}` : ""}`, meta: meta(1) };
      const row = body.rows?.[0];
      const notes = [`window ${start}..${end}`];
      // No row means the site had no Google impressions for this query in the window: reported as not found.
      if (!row || typeof row.position !== "number" || !Number.isFinite(row.position)) return { ok: true, hits: [], scanned: 0, resultTotal: null, status: "ok", meta: meta(1, notes) };
      return {
        ok: true, scanned: 1, resultTotal: null, status: "ok",
        hits: [{ rank: Math.max(1, Math.round(row.position)), url: siteHomeUrl(siteUrl), title: "혜전대학교", snippet: `average position ${row.position.toFixed(1)}, impressions ${row.impressions ?? 0}` }],
        meta: meta(1, [...notes, `position ${row.position.toFixed(2)}`, `impressions ${row.impressions ?? 0}`]),
      };
    } catch (error) {
      return { ok: false, hits: [], scanned: 0, status: "error", errorMessage: error instanceof Error ? error.message : "Search Console request failed", meta: meta(0) };
    }
  }
}
