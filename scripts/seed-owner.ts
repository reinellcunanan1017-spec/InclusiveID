// Development only: creates a sign-in that owns the demo clinic.
// Running it again sets a new password.
import "dotenv/config";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { db } from "../src/data/database.js";

if (process.env.NODE_ENV !== "development") {
  throw new Error("seed:owner only runs when NODE_ENV=development.");
}
if (!db.prepare("SELECT 1 FROM identities WHERE id = 'demo-clinic'").get()) {
  throw new Error("Run 'npm run seed:demo' first.");
}

const email = "secretary@demo.test";
const password = randomBytes(9).toString("base64url");
const salt = randomBytes(16).toString("hex");
const hash = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
const now = new Date().toISOString();

db.prepare(
  `INSERT INTO user_accounts (id, email, password_hash, email_verified_at, registration_version, created_at, updated_at)
   VALUES (?, ?, ?, ?, 2, ?, ?)
   ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at`
).run(randomUUID(), email, hash, now, now, now);

const account = db.prepare("SELECT id FROM user_accounts WHERE email = ?").get(email) as { id: string };

db.prepare(
  `INSERT OR IGNORE INTO identity_ownership (id, account_id, identity_id, status, created_at, verified_at)
   VALUES (?, ?, 'demo-clinic', 'active', ?, ?)`
).run(randomUUID(), account.id, now, now);

console.log(`Demo sign-in\n  Email:    ${email}\n  Password: ${password}`);
