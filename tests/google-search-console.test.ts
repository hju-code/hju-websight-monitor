import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { GoogleSearchConsoleCollector, searchConsoleWindow, siteHomeUrl } from "../src/collectors/google";
import { matchSchool } from "../src/matcher/school";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEY = JSON.stringify({ client_email: "websight@test.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), token_uri: "https://oauth2.googleapis.com/token" });
const NOW = new Date("2026-12-10T03:00:00Z"); // 12-10 in Korea → window 2026-11-10..12-07
const request = { keyword: "혜전대학교", engine: "google" as const, tab: "web" as const, scanDepth: 100 };

function setEnv() { process.env.GOOGLE_SC_SITE_URL = "sc-domain:hj.ac.kr"; process.env.GOOGLE_SC_CREDENTIALS = KEY; delete process.env.GOOGLE_SC_CREDENTIALS_FILE; }

test("uses the 28 days ending three days ago in Korean time and the site's own address", () => {
  assert.deepEqual(searchConsoleWindow(NOW), { start: "2026-11-10", end: "2026-12-07" });
  assert.equal(siteHomeUrl("sc-domain:hj.ac.kr"), "https://www.hj.ac.kr/");
  assert.equal(siteHomeUrl("https://www.hj.ac.kr/"), "https://www.hj.ac.kr/");
});

test("signs a service-account token, queries the keyword and maps the average position to a school rank", async () => {
  setEnv();
  const calls: { url: string; body: string }[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: String(init?.body) });
    if (String(url).includes("oauth2")) {
      const assertion = new URLSearchParams(String(init?.body)).get("assertion")!;
      const [h, c, sig] = assertion.split(".");
      assert.ok(createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, sig, "base64url"));
      assert.equal(JSON.parse(Buffer.from(c, "base64url").toString()).scope, "https://www.googleapis.com/auth/webmasters.readonly");
      return Response.json({ access_token: "token-1", expires_in: 3600 });
    }
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer token-1");
    return Response.json({ rows: [{ keys: ["혜전대학교"], position: 2.4, impressions: 1200 }] });
  }) as unknown as typeof fetch;
  const collector = new GoogleSearchConsoleCollector(fetcher, () => NOW);
  const result = await collector.collect(request);
  assert.equal(result.ok, true);
  assert.equal(calls[1].url, "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Ahj.ac.kr/searchAnalytics/query");
  const body = JSON.parse(calls[1].body);
  assert.equal(body.startDate, "2026-11-10"); assert.equal(body.endDate, "2026-12-07");
  assert.equal(body.dimensionFilterGroups[0].filters[0].expression, "혜전대학교");
  assert.equal(matchSchool(result.hits).schoolRank, 2);
  await collector.collect(request);
  assert.equal(calls.filter(c => c.url.includes("oauth2")).length, 1, "token is reused");
});

test("no impressions is not found, and missing setup or API errors are reported without throwing", async () => {
  setEnv();
  const empty = new GoogleSearchConsoleCollector((async (url: string) => String(url).includes("oauth2") ? Response.json({ access_token: "t" }) : Response.json({})) as unknown as typeof fetch, () => NOW);
  const none = await empty.collect(request);
  assert.equal(none.ok, true); assert.equal(matchSchool(none.hits).status, "not_found");
  const denied = new GoogleSearchConsoleCollector((async (url: string) => String(url).includes("oauth2") ? Response.json({ access_token: "t" }) : Response.json({ error: { status: "PERMISSION_DENIED" } }, { status: 403 })) as unknown as typeof fetch, () => NOW);
  const err = await denied.collect(request);
  assert.equal(err.ok, false); assert.match(err.errorMessage ?? "", /403 PERMISSION_DENIED/);
  delete process.env.GOOGLE_SC_CREDENTIALS;
  const unset = await new GoogleSearchConsoleCollector(fetch, () => NOW).collect(request);
  assert.equal(unset.ok, false); assert.equal(unset.meta.requestCount, 0);
});
