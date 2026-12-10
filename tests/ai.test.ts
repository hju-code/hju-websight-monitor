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
test("answers speak for Hyejeon and are rewritten once if they admit missing material", async () => {
  const { ANSWER_INSTRUCTIONS, hasGapPhrase } = await import("../src/kin/ai");
  assert.match(ANSWER_INSTRUCTIONS, /혜전대학교 입장/);
  assert.match(ANSWER_INSTRUCTIONS, /다른 대학을 평가·비교하거나/);
  assert.equal(hasGapPhrase("혜전대학교 자료에는 호텔조리계열의 편입 현황이 별도로 소개되어 있지 않아 문의가 필요합니다."), true);
  assert.equal(hasGapPhrase("제공된 정보만으로는 단정하기 어려워요."), true);
  assert.equal(hasGapPhrase("연성대와 한국관광대의 정보는 확인되지 않습니다."), true);
  assert.equal(hasGapPhrase("1학년 2학기부터 한식·서양식·일식·중식 전공 중 희망 전공을 선택할 수 있습니다."), false);
  const original = globalThis.fetch; const oldKey = process.env.OPENAI_API_KEY; process.env.OPENAI_API_KEY = "test-key";
  const instructions: string[] = []; const replies = ["자료에는 편입 현황이 나와 있지 않습니다.", "혜전대학교 호텔조리계열에서 원하는 전공을 배우며 편입을 준비해 보세요."];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/embeddings")) return new Response(JSON.stringify({ data: [{ embedding: [1, 0] }] }), { status: 200 });
    instructions.push(String(JSON.parse(String(init?.body)).instructions));
    return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: replies.shift() }] }] }), { status: 200 });
  };
  try {
    const result = await draftFromKnowledge("편입하기 좋은 곳은?", [{ title: "모집요강", summary: "호텔조리계열 전공 선택", embedding: [1, 0], kind: "admission" }]);
    assert.equal(result.answer, "혜전대학교 호텔조리계열에서 원하는 전공을 배우며 편입을 준비해 보세요.");
    assert.equal(instructions.length, 2);
    assert.match(instructions[1], /없다는 표현이 있었습니다/);
  } finally { globalThis.fetch = original; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});
test("the excluded department never reaches the model or the answer", async () => {
  const { withoutRestricted, mentionsRestricted, ANSWER_INSTRUCTIONS } = await import("../src/kin/ai");
  assert.match(ANSWER_INSTRUCTIONS, /호텔관광서비스과는 어떤 경우에도 언급하지/);
  assert.equal(withoutRestricted("37 명불혜전, 혜전대학교 호텔관광서비스과 실무 중심의 교수진 편입학 현황"), "");
  assert.equal(withoutRestricted("인문 사회 유통경영과 2 25 14 3 5 2 1 호텔관광서비스과 2 33 25 5 2 1 사회복지과 2 50 25 13 9 2 1 유아교육과 ★ 3 30"), "인문 사회 유통경영과 2 25 14 3 5 2 1 사회복지과 2 50 25 13 9 2 1 유아교육과 ★ 3 30");
  assert.equal(withoutRestricted("호텔조리계열 편입학 진학: 경기대학교, 우송대학교"), "호텔조리계열 편입학 진학: 경기대학교, 우송대학교");
  assert.equal(mentionsRestricted("호텔 관광 서비스과에서는"), true);
  assert.equal(mentionsRestricted("호텔조리계열과 외식창업조리과"), false);
  const original = globalThis.fetch; const oldKey = process.env.OPENAI_API_KEY; process.env.OPENAI_API_KEY = "test-key";
  const sent: string[] = []; let replies = ["호텔관광서비스과도 있습니다.", "호텔조리계열을 권해 드립니다."];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/embeddings")) return new Response(JSON.stringify({ data: [{ embedding: [1, 0] }] }), { status: 200 });
    sent.push(String(JSON.parse(String(init?.body)).input[0].content[0].text));
    return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: replies.shift() }] }] }), { status: 200 });
  };
  const entries = [
    { title: "모집요강", summary: "37 명불혜전, 혜전대학교 호텔관광서비스과 소개", embedding: [1, 0], kind: "admission" as const },
    { title: "모집요강", summary: "40 명불혜전, 혜전대학교 호텔조리계열 한식·양식 전공 선택", embedding: [1, 0], kind: "admission" as const },
  ];
  try {
    assert.equal((await draftFromKnowledge("호텔 학과 있나요?", entries)).answer, "호텔조리계열을 권해 드립니다.");
    assert.ok(sent.every(text => !mentionsRestricted(text.replace(/사용자가 입력한 질문:[^\n]*/, ""))));
    replies = ["호텔관광서비스과가 있습니다.", "호텔관광서비스과를 권합니다."];
    await assert.rejects(draftFromKnowledge("호텔 학과 있나요?", entries), /답변을 만들지 못했습니다/);
  } finally { globalThis.fetch = original; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});