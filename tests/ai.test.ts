import { test } from "node:test";
import assert from "node:assert/strict";
import { aiConfig, detectDepartment, prepareKnowledge, draftFromKnowledge } from "../src/kin/ai";

test("missing API key fails clearly", () => {
  const oldKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try { assert.throws(() => aiConfig(), /OPENAI_API_KEY/); }
  finally { if (oldKey !== undefined) process.env.OPENAI_API_KEY = oldKey; }
});

test("identifies only registered departments from a user-provided question", async () => {
  const original = globalThis.fetch; const oldKey = process.env.OPENAI_API_KEY; process.env.OPENAI_API_KEY = "test-key";
  globalThis.fetch = async () => new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: '{"department":"간호학과","needsDepartment":true}' }] }] }), { status: 200 });
  try {
    assert.deepEqual(await detectDepartment("간호과가 궁금합니다", ["간호학과"]), { department: "간호학과", needsDepartment: true });
    assert.deepEqual(await detectDepartment("간호과가 궁금합니다", ["조리학과"]), { department: "", needsDepartment: true });
  } finally { globalThis.fetch = original; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});

test("school materials are indexed and retrieved for an independently supplied topic", async () => {
  const original = globalThis.fetch;
  const oldKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-key";
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    const body = JSON.parse(String(init?.body));
    requests.push({ path, body });
    const result = path.endsWith("/embeddings") ? { data: [{ embedding: [1, 0] }] } : { output: [{ content: [{ type: "output_text", text: "학교 자료에 기반한 내용" }] }] };
    return new Response(JSON.stringify(result), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const indexed = await prepareKnowledge("입학 안내", "공식 입학 안내 자료", []);
    const result = await draftFromKnowledge("지원 자격", [{ title: "입학 안내", summary: indexed.summary, embedding: indexed.embedding, kind: "admission" }]);
    assert.equal(result.answer, "학교 자료에 기반한 내용");
    assert.deepEqual(result.sources, ["입학 안내"]);
    assert.equal(requests.length, 4);
    assert.ok(requests.filter(r => r.path.endsWith("/responses")).every(r => r.body.store === false));
    assert.ok(!JSON.stringify(requests).includes("kin.naver.com"));
  } finally { globalThis.fetch = original; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});

test("defaults to the supported model and gives reasoning models room to answer", async () => {
  const { DEFAULT_RESPONSE_MODEL, responseOptions } = await import("../src/kin/ai");
  assert.equal(DEFAULT_RESPONSE_MODEL, "gpt-6-luna");
  assert.deepEqual(responseOptions("gpt-4.1-mini"), { max_output_tokens: 1600 });
  assert.deepEqual(responseOptions("gpt-6-luna"), { max_output_tokens: 6000, reasoning: { effort: "low" } });
  const original = globalThis.fetch; const oldKey = process.env.OPENAI_API_KEY; const oldModel = process.env.OPENAI_RESPONSE_MODEL;
  process.env.OPENAI_API_KEY = "test-key"; delete process.env.OPENAI_RESPONSE_MODEL;
  let sent: Record<string, unknown> = {};
  globalThis.fetch = async (_url, init) => { sent = JSON.parse(String(init?.body)); return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: '{"department":"","needsDepartment":false}' }] }] }), { status: 200 }); };
  try {
    await detectDepartment("입학 일정", ["간호학과"]);
    assert.equal(sent.model, "gpt-6-luna"); assert.deepEqual(sent.reasoning, { effort: "low" }); assert.equal(sent.max_output_tokens, 6000);
  } finally {
    globalThis.fetch = original;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey;
    if (oldModel !== undefined) process.env.OPENAI_RESPONSE_MODEL = oldModel;
  }
});

test("answers are kept in Korean: an English reply is asked for again once", async () => {
  const { isMostlyKorean } = await import("../src/kin/ai");
  assert.equal(isMostlyKorean("모집요강 PDF에 따르면 수시 1차 원서 접수는 9월입니다."), true);
  assert.equal(isMostlyKorean("According to the admission guide, applications open in September."), false);
  assert.equal(isMostlyKorean(""), false);
  const original = globalThis.fetch; const oldKey = process.env.OPENAI_API_KEY; process.env.OPENAI_API_KEY = "test-key";
  const instructions: string[] = []; let replies = ["The application period starts in September.", "원서 접수는 9월에 시작합니다."];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(url).endsWith("/embeddings")) return new Response(JSON.stringify({ data: [{ embedding: [1, 0] }] }), { status: 200 });
    instructions.push(String(body.instructions));
    return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: replies.shift() ?? "English again" }] }] }), { status: 200 });
  };
  const entries = [{ title: "모집요강", summary: "원서 접수 9월", embedding: [1, 0], kind: "admission" as const }];
  try {
    assert.equal((await draftFromKnowledge("원서 접수는 언제인가요?", entries)).answer, "원서 접수는 9월에 시작합니다.");
    assert.equal(instructions.length, 2);
    assert.ok(instructions.every(i => i.includes("한국어로만")));
    assert.match(instructions[1], /한국어가 아니었습니다/);
    replies = ["Still English.", "English again."];
    await assert.rejects(draftFromKnowledge("원서 접수는 언제인가요?", entries), /한국어 답변을 만들지 못했습니다/);
  } finally { globalThis.fetch = original; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});