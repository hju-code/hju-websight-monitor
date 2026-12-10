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

test("answers drop markdown that Naver Kin would show literally", async () => {
  const { plainAnswerText } = await import("../src/kin/ai");
  assert.equal(plainAnswerText("원서 접수는 **수시 1차가 9월 7일부터 9월 30일까지**, **수시 2차**입니다."), "원서 접수는 수시 1차가 9월 7일부터 9월 30일까지, 수시 2차입니다.");
  assert.equal(plainAnswerText("## 실습 안내\n- 식음료 실습실 운영\n- `MICE` 분야"), "실습 안내\n- 식음료 실습실 운영\n- MICE 분야");
  assert.equal(plainAnswerText("짝이 안 맞는 **기호"), "짝이 안 맞는 기호");
  assert.equal(plainAnswerText("2*3=6, 학점 4.5 만점"), "2*3=6, 학점 4.5 만점");
});