// Development only: creates an owner and a staff sign-in for the demo businesses.
// Running it again sets new passwords.
import "dotenv/config";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { db } from "../src/data/database.js";
import { addStaff } from "../src/services/business.js";

if (process.env.NODE_ENV !== "development") {
  throw new Error("seed:owner only runs when NODE_ENV=development.");
}
const demos = db.prepare("SELECT id FROM identities WHERE id LIKE 'demo-%'").all() as Array<{ id: string }>;
if (demos.length === 0) throw new Error("Run 'npm run seed:demo' first.");

const now = new Date().toISOString();

function account(email: string): string {
  const password = randomBytes(9).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const hash = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
  db.prepare(
    `INSERT INTO user_accounts (id, email, password_hash, email_verified_at, registration_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, 2, ?, ?)
     ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at`
  ).run(randomUUID(), email, hash, now, now, now);
  console.log(`  ${email}\n  Password: ${password}\n`);
  return (db.prepare("SELECT id FROM user_accounts WHERE email = ?").get(email) as { id: string }).id;
}

console.log("Owner sign-in:");
const ownerId = account("owner@demo.test");
for (const { id } of demos) {
  // Replaces the earlier demo owner so each demo business has one.
  db.prepare("UPDATE identity_ownership SET status = 'revoked' WHERE identity_id = ? AND status IN ('pending','active') AND account_id <> ?")
    .run(id, ownerId);
  db.prepare(
    `INSERT OR IGNORE INTO identity_ownership (id, account_id, identity_id, status, created_at, verified_at)
     VALUES (?, ?, ?, 'active', ?, ?)`
  ).run(randomUUID(), ownerId, id, now, now);
}

console.log("Staff sign-in:");
account("secretary@demo.test");
for (const { id } of demos) addStaff(db, id, "secretary@demo.test");
