import { test } from "node:test";
import assert from "node:assert/strict";
import { isSafeMutation } from "../src/auth/csrf";
test("same-origin requests pass and cross-site requests fail", () => {
  assert.equal(isSafeMutation(new Request("https://example.org/api", { method: "POST", headers: { origin: "https://example.org" } })), true);
  assert.equal(isSafeMutation(new Request("https://example.org/api", { method: "POST", headers: { origin: "https://attacker.org" } })), false);
  assert.equal(isSafeMutation(new Request("https://example.org/api", { method: "POST", headers: { "sec-fetch-site": "cross-site" } })), false);
});
test("behind a reverse proxy the forwarded public origin is accepted", () => {
  const proxied = (origin: string) => new Request("http://127.0.0.1:3040/websight/api/auth", { method: "POST", headers: { origin, "x-forwarded-host": "invite.hj.ac.kr", "x-forwarded-proto": "https" } });
  assert.equal(isSafeMutation(proxied("https://invite.hj.ac.kr")), true);
  assert.equal(isSafeMutation(proxied("http://invite.hj.ac.kr")), false);
  assert.equal(isSafeMutation(proxied("https://attacker.org")), false);
  const noProxyHeaders = new Request("http://127.0.0.1:3040/websight/api/auth", { method: "POST", headers: { origin: "https://invite.hj.ac.kr" } });
  assert.equal(isSafeMutation(noProxyHeaders), false);
});
