import type { Queryable } from "../auth/password-service";
import type { KnowledgeEntry } from "../kin/types";

/** One row per knowledge document (see db/009_knowledge_docs.sql); newest first. */
export class PostgresKnowledgeStore {
  constructor(private db: Queryable) {}

  async list(): Promise<KnowledgeEntry[]> {
    const result = await this.db.query("SELECT data FROM websight.knowledge_docs ORDER BY seq DESC");
    return (result.rows as { data: KnowledgeEntry }[]).map(row => row.data);
  }

  async get(id: string): Promise<KnowledgeEntry | null> {
    const result = await this.db.query("SELECT data FROM websight.knowledge_docs WHERE id=$1", [id]);
    return (result.rows[0] as { data: KnowledgeEntry } | undefined)?.data ?? null;
  }

  async insert(entry: KnowledgeEntry): Promise<void> {
    await this.db.query("INSERT INTO websight.knowledge_docs (id,data) VALUES ($1,$2::jsonb)", [entry.id, JSON.stringify(entry)]);
  }

  async setActive(id: string, active: boolean, updatedAt: string): Promise<boolean> {
    const result = await this.db.query(
      "UPDATE websight.knowledge_docs SET data = data || jsonb_build_object('isActive', $2::boolean, 'updatedAt', $3::text) WHERE id=$1 RETURNING id",
      [id, active, updatedAt],
    );
    return result.rows.length > 0;
  }

  /** Department names of active department entries that have an embedding, without loading the documents. */
  async activeDepartmentNames(): Promise<string[]> {
    const result = await this.db.query(
      `SELECT DISTINCT data->>'departmentName' AS name FROM websight.knowledge_docs
       WHERE data->>'isActive' = 'true' AND data->>'category' = 'department'
         AND coalesce(data->>'departmentName', '') <> ''
         AND jsonb_typeof(data->'embedding') = 'array' AND jsonb_array_length(data->'embedding') > 0`,
    );
    return (result.rows as { name: string }[]).map(row => row.name);
  }
}
