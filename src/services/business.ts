// Who may do what for a business, and which businesses customers can pick.
import type { DatabaseSync } from "node:sqlite";

export const MODES = ["queue", "appointment", "job"] as const;
export type Mode = (typeof MODES)[number];
export type Role = "owner" | "staff";

export class BusinessError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const HAS_OWNER = "EXISTS (SELECT 1 FROM identity_ownership o WHERE o.identity_id = i.id AND o.status = 'active')";

export function roleFor(db: DatabaseSync, identityId: string, accountId: string): Role | null {
  const owner = db.prepare(
    `SELECT 1 FROM identity_ownership o JOIN identities i ON i.id = o.identity_id
     WHERE o.identity_id = ? AND o.account_id = ? AND o.status = 'active' AND i.entity_type = 'business'`
  ).get(identityId, accountId);
  if (owner) return "owner";
  // Staff access ends if the business no longer has an approved owner.
  const staff = db.prepare(
    `SELECT 1 FROM business_members m JOIN identities i ON i.id = m.identity_id
     WHERE m.identity_id = ? AND m.account_id = ? AND ${HAS_OWNER}`
  ).get(identityId, accountId);
  return staff ? "staff" : null;
}

export function getMode(db: DatabaseSync, identityId: string): Mode {
  const row = db.prepare("SELECT mode FROM business_settings WHERE identity_id = ?")
    .get(identityId) as { mode: Mode } | undefined;
  return row?.mode ?? "queue";
}

export function setMode(db: DatabaseSync, identityId: string, mode: string): { mode: Mode } {
  if (!MODES.includes(mode as Mode)) throw new BusinessError(400, "Mode must be queue, appointment or job.");
  db.prepare(
    `INSERT INTO business_settings (identity_id, mode) VALUES (?, ?)
     ON CONFLICT(identity_id) DO UPDATE SET mode = excluded.mode`
  ).run(identityId, mode);
  return { mode: mode as Mode };
}

export function myBusinesses(db: DatabaseSync, accountId: string) {
  const rows = db.prepare(
    `SELECT i.id, i.display_name AS name FROM identities i
     WHERE i.entity_type = 'business' AND (
       i.id IN (SELECT identity_id FROM identity_ownership WHERE account_id = ? AND status = 'active')
       OR i.id IN (SELECT identity_id FROM business_members WHERE account_id = ?))
     ORDER BY i.display_name`
  ).all(accountId, accountId) as unknown as Array<{ id: string; name: string }>;
  return rows.flatMap(row => {
    const role = roleFor(db, row.id, accountId);
    return role ? [{ ...row, role, mode: getMode(db, row.id) }] : [];
  });
}

// Customers only see businesses with an approved owner and at least one service.
export function directory(db: DatabaseSync): Array<{ id: string; name: string }> {
  return db.prepare(
    `SELECT i.id, i.display_name AS name FROM identities i
     WHERE i.entity_type = 'business' AND ${HAS_OWNER}
       AND EXISTS (SELECT 1 FROM business_services s WHERE s.identity_id = i.id)
     ORDER BY i.display_name LIMIT 20`
  ).all() as unknown as Array<{ id: string; name: string }>;
}

export function listStaff(db: DatabaseSync, identityId: string) {
  return db.prepare(
    `SELECT a.id AS accountId, COALESCE(a.email, a.phone_e164) AS contact
     FROM business_members m JOIN user_accounts a ON a.id = m.account_id
     WHERE m.identity_id = ? ORDER BY m.created_at`
  ).all(identityId);
}

export function addStaff(db: DatabaseSync, identityId: string, identifier: string) {
  const value = identifier.trim().toLowerCase();
  const account = db.prepare(
    `SELECT id FROM user_accounts WHERE status = 'active' AND
       ((email = ? AND email_verified_at IS NOT NULL) OR (phone_e164 = ? AND phone_verified_at IS NOT NULL))`
  ).get(value, value) as { id: string } | undefined;
  if (!account) throw new BusinessError(404, "No verified account uses that email or number.");
  if (roleFor(db, identityId, account.id) === "owner") throw new BusinessError(409, "That account is already the owner.");
  db.prepare("INSERT OR IGNORE INTO business_members VALUES (?, ?, ?)")
    .run(identityId, account.id, new Date().toISOString());
  return { accountId: account.id };
}

export function removeStaff(db: DatabaseSync, identityId: string, accountId: string) {
  db.prepare("DELETE FROM business_members WHERE identity_id = ? AND account_id = ?").run(identityId, accountId);
  return { removed: true };
}
