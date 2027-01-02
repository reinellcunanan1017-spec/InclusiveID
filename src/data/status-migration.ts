import type { DatabaseSync } from "node:sqlite";

// SQLite cannot alter a CHECK constraint, so the affected table is rebuilt.
function rebuild(db: DatabaseSync, table: string, from: string, to: string): void {
  const row = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?"
  ).get(table) as { sql: string } | undefined;

  if (!row || !row.sql.includes(from)) return;

  const indexes = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type IN ('index','trigger') AND tbl_name = ? AND sql IS NOT NULL"
  ).all(table) as Array<{ sql: string }>;

  const temp = `${table}_rebuild`;
  const createSql = row.sql
    .replace(from, to)
    .replace(new RegExp(`CREATE TABLE\\s+"?${table}"?`), `CREATE TABLE ${temp}`);

  db.exec("PRAGMA foreign_keys = OFF;");
  try {
    db.exec("BEGIN IMMEDIATE;");
    try {
      db.exec(createSql);
      db.exec(`INSERT INTO ${temp} SELECT * FROM ${table};`);
      db.exec(`DROP TABLE ${table};`);
      db.exec(`ALTER TABLE ${temp} RENAME TO ${table};`);
      for (const index of indexes) db.exec(index.sql);
      if (db.prepare("PRAGMA foreign_key_check").all().length > 0) {
        throw new Error(`Foreign key check failed while rebuilding ${table}.`);
      }
      db.exec("COMMIT;");
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
  }
}

export function migrateStatusConstraints(db: DatabaseSync): void {
  // Evidence review writes 'approved'; the original constraint did not allow it.
  rebuild(db, "trust_evidence",
    "('pending', 'active', 'rejected', 'revoked')",
    "('pending', 'approved', 'active', 'rejected', 'revoked')");

  // Ownership review writes 'rejected'; the original constraint did not allow it.
  rebuild(db, "identity_ownership",
    "('pending', 'active', 'revoked')",
    "('pending', 'active', 'rejected', 'revoked')");
}
