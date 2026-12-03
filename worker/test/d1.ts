// Simula o D1 da Cloudflare com o SQLite embutido no Node, para os testes.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

class Stmt {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...p: unknown[]) { return new Stmt(this.db, this.sql, p); }
  private conv() { return this.params.map((v) => (v === undefined ? null : v)) as never[]; }
  private s() { return this.db.prepare(this.sql.replace(/\?(\d+)/g, "?$1")); }
  async all<T>() { return { results: this.s().all(...this.conv()) as T[] }; }
  async first<T>() { return (this.s().get(...this.conv()) as T) ?? null; }
  async run() { const r = this.s().run(...this.conv()); return { meta: { changes: Number(r.changes) } }; }
}

export function makeD1(): D1Database {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  return {
    prepare: (sql: string) => new Stmt(db, sql),
    batch: async (stmts: Stmt[]) => Promise.all(stmts.map((s) => s.run())),
    exec: async (sql: string) => db.exec(sql),
  } as unknown as D1Database;
}
