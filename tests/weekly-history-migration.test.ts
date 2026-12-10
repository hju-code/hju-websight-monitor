import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("weekly history migration backfills scheduled records only and survives snapshot deletion", async () => {
 const db = new PGlite();
 try {
  for (const file of ["001_websight_schema.sql", "004_result_total.sql"]) await db.exec(await readFile(`db/${file}`, "utf8"));
  await db.exec(`INSERT INTO websight.runs (triggered_by,status) VALUES ('schedule','ok'),('manual','ok'); INSERT INTO websight.rank_snapshots (run_id,keyword_id,channel_id,collected_at,school_rank,school_status,result_total) SELECT r.id,k.id,c.id,now(),3,'ok',42 FROM websight.runs r CROSS JOIN (SELECT id FROM websight.keywords LIMIT 1) k CROSS JOIN (SELECT id FROM websight.channels LIMIT 1) c;`);
  const migration = await readFile("db/008_weekly_rank_history.sql", "utf8"); await db.exec(migration); await db.exec(migration);
  await db.exec("DELETE FROM websight.rank_snapshots");
  const result = await db.query<{ count: number; total: number }>("SELECT count(*)::int AS count, max(result_total)::int AS total FROM websight.rank_weekly_history");
  assert.deepEqual(result.rows[0], { count: 1, total: 42 });
 } finally { await db.close(); }
});
