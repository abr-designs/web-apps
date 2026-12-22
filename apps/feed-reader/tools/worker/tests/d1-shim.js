// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Minimal Cloudflare D1 stand-in over node:sqlite, for tests only.

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

class Statement {
  constructor(db, sql, args = []) {
    this.db = db;
    this.sql = sql;
    this.args = args;
  }

  bind(...args) {
    // D1 rejects statements with more than 100 bound parameters.
    if (args.length > 100) throw new Error('D1_ERROR: too many SQL variables');
    return new Statement(this.db, this.sql, args);
  }

  async all() {
    return { results: this.db.prepare(this.sql).all(...this.args) };
  }

  async first() {
    return this.db.prepare(this.sql).get(...this.args) ?? null;
  }

  async run() {
    const info = this.db.prepare(this.sql).run(...this.args);
    return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
  }
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function createTestDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  return {
    raw: db,
    prepare: (sql) => new Statement(db, sql),
    batch: async (statements) => Promise.all(statements.map((s) => s.run())),
  };
}
