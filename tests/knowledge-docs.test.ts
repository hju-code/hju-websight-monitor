import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PostgresKnowledgeStore } from "../src/db/knowledge-store";
import type { KnowledgeEntry } from "../src/kin/types";

const entry = (id: string, extra: Partial<KnowledgeEntry> = {}): KnowledgeEntry =>
  ({ id, category: "admission", title: id, body: "본문", isActive: true, updatedAt: "2026-12-01T00:00:00.000Z", ...extra });

async function setup() {
  const db = new PGlite();
  await db.exec(await readFile("db/006_app_state.sql", "utf8"));
  return db;
}

test("migration 009 moves knowledge out of app_state in newest-first order and can run twice", async () => {
  const db = await setup();
  try {
    const state = { version: 1, questions: [{ id: "q1" }], knowledge: [entry("kb-new", { sections: [{ page: 1, text: "쪽", embedding: [0.1, 0.2] }] }), entry("kb-old")] };
    await db.query("INSERT INTO websight.app_state (id,data) VALUES (1,$1::jsonb)", [JSON.stringify(state)]);
    const migration = await readFile("db/009_knowledge_docs.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const store = new PostgresKnowledgeStore(db);
    const listed = await store.list();
    assert.deepEqual(listed.map(k => k.id), ["kb-new", "kb-old"]);
    assert.deepEqual(listed[0].sections?.[0].embedding, [0.1, 0.2]);
    const after = (await db.query<{ data: { knowledge: unknown[]; questions: unknown[] } }>("SELECT data FROM websight.app_state WHERE id=1")).rows[0].data;
    assert.deepEqual(after.knowledge, []);
    assert.equal(after.questions.length, 1);
  } finally { await db.close(); }
});

test("knowledge table store inserts, reads one entry, toggles active and lists departments", async () => {
  const db = await setup();
  try {
    await db.exec(await readFile("db/009_knowledge_docs.sql", "utf8"));
    const store = new PostgresKnowledgeStore(db);
    await store.insert(entry("kb-a"));
    await store.insert(entry("kb-dept", { category: "department", departmentName: "간호학과", embedding: [1, 2] }));
    await store.insert(entry("kb-dept-noembed", { category: "department", departmentName: "물리치료과" }));
    assert.equal((await store.list())[0].id, "kb-dept-noembed");
    assert.equal((await store.get("kb-a"))?.title, "kb-a");
    assert.equal(await store.get("missing"), null);
    assert.deepEqual(await store.activeDepartmentNames(), ["간호학과"]);
    assert.equal(await store.setActive("kb-dept", false, "2026-12-10T00:00:00.000Z"), true);
    const toggled = await store.get("kb-dept");
    assert.equal(toggled?.isActive, false);
    assert.equal(toggled?.updatedAt, "2026-12-10T00:00:00.000Z");
    assert.deepEqual(toggled?.embedding, [1, 2]);
    assert.deepEqual(await store.activeDepartmentNames(), []);
    assert.equal(await store.setActive("missing", true, "2026-12-10T00:00:00.000Z"), false);
  } finally { await db.close(); }
});
