
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { QUEUE_SCHEMA } from "./queue-schema.js";
import { BUSINESS_SCHEMA } from "./business-schema.js";
import { migrateStatusConstraints } from "./status-migration.js";

// Store database in the project root.
const databasePath = join(
  process.cwd(),
  "data",
  "identity-trust.db"
);

mkdirSync(dirname(databasePath), { recursive: true });

// Open database.
export const db = new DatabaseSync(databasePath);

// Database configuration.
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA journal_mode = WAL;");

// Create existing and new database tables.
db.exec(`

  -- EXISTING TABLES

  CREATE TABLE IF NOT EXISTS identities (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    occupation TEXT NOT NULL,
    service_area TEXT NOT NULL,
    skills_json TEXT NOT NULL DEFAULT '[]',
    verification_status TEXT NOT NULL DEFAULT 'self-declared',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trust_evidence (
    id TEXT PRIMARY KEY,
    identity_id TEXT NOT NULL,
    skill TEXT NOT NULL,
    evidence_description TEXT NOT NULL,
    evidence_reference TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'rejected', 'revoked')),
    submitted_at TEXT NOT NULL,
    reviewed_at TEXT,
    verifier_id TEXT,
    decision_reason TEXT,
    FOREIGN KEY (identity_id)
      REFERENCES identities(id)
      ON DELETE RESTRICT
  );

  CREATE TABLE IF NOT EXISTS audit_records (
    id TEXT PRIMARY KEY,
    evidence_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK (
      action IN (
        'evidence_submitted',
        'evidence_approved',
        'evidence_rejected'
      )
    ),
    actor_id TEXT NOT NULL,
    reason TEXT,
    timestamp TEXT NOT NULL,
    FOREIGN KEY (evidence_id)
      REFERENCES trust_evidence(id)
      ON DELETE RESTRICT
  );

  -- USER ACCOUNTS

  CREATE TABLE IF NOT EXISTS user_accounts (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active'
      CHECK (status IN ('active', 'disabled')),
    email_verified_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    phone_e164 TEXT,
    phone_verified_at TEXT,
    registration_version INTEGER NOT NULL DEFAULT 1
      CHECK (registration_version IN (1, 2))
  );

  -- IDENTITY OWNERSHIP

 
CREATE TABLE IF NOT EXISTS identity_ownership (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  identity_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'revoked')),
  claim_method TEXT NOT NULL DEFAULT 'manual_review',
  created_at TEXT NOT NULL,
  verified_at TEXT,

  FOREIGN KEY (account_id)
    REFERENCES user_accounts(id)
    ON DELETE RESTRICT,

  FOREIGN KEY (identity_id)
    REFERENCES identities(id)
    ON DELETE RESTRICT
);
  -- ACCOUNT ROLES

  CREATE TABLE IF NOT EXISTS account_roles (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    role TEXT NOT NULL
      CHECK (role IN ('reviewer', 'admin')),
    assigned_by TEXT,
    created_at TEXT NOT NULL,

    FOREIGN KEY (account_id)
      REFERENCES user_accounts(id)
      ON DELETE RESTRICT,

    FOREIGN KEY (assigned_by)
      REFERENCES user_accounts(id)
      ON DELETE RESTRICT,

    UNIQUE (account_id, role)
  );

  CREATE INDEX IF NOT EXISTS idx_account_roles_account
    ON account_roles(account_id);

      -- OWNERSHIP AUDIT RECORDS

  CREATE TABLE IF NOT EXISTS ownership_audit_records (
    id TEXT PRIMARY KEY,
    ownership_id TEXT NOT NULL,
    action TEXT NOT NULL
      CHECK (action IN (
  'ownership_approved',
  'ownership_rejected',
  'ownership_revoked'
   )),
    actor_account_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    timestamp TEXT NOT NULL,

    FOREIGN KEY (ownership_id)
      REFERENCES identity_ownership(id)
      ON DELETE RESTRICT,

    FOREIGN KEY (actor_account_id)
      REFERENCES user_accounts(id)
      ON DELETE RESTRICT
  );

  CREATE INDEX IF NOT EXISTS idx_ownership_audit_claim
    ON ownership_audit_records(ownership_id);

  -- AUTHENTICATION SESSIONS


  CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,

    FOREIGN KEY (account_id)
      REFERENCES user_accounts(id)
      ON DELETE CASCADE
  );

  -- EXISTING INDEXES

  CREATE INDEX IF NOT EXISTS idx_evidence_identity
    ON trust_evidence(identity_id);

  CREATE INDEX IF NOT EXISTS idx_audit_evidence
    ON audit_records(evidence_id);

  -- NEW INDEXES

  CREATE INDEX IF NOT EXISTS idx_ownership_account
    ON identity_ownership(account_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_identity_ownership_current_claim
    ON identity_ownership(identity_id)
    WHERE status IN ('pending', 'active');

  CREATE INDEX IF NOT EXISTS idx_sessions_account
    ON user_sessions(account_id);

  CREATE INDEX IF NOT EXISTS idx_sessions_expiration
    ON user_sessions(expires_at);

`);
// IDENTITY PRIVACY AND CREATOR PROVENANCE MIGRATION

const identityColumns = db.prepare(
  "PRAGMA table_info(identities)"
).all() as Array<{ name: string }>;

if (!identityColumns.some(column => column.name === "visibility")) {
  db.exec(`
    ALTER TABLE identities
    ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'public', 'restricted'))
  `);
}

if (!identityColumns.some(column => column.name === "created_by_account_id")) {
  db.exec(`
    ALTER TABLE identities
    ADD COLUMN created_by_account_id TEXT
    REFERENCES user_accounts(id)
    ON DELETE RESTRICT
  `);
}
// IDENTITY ACCESS GRANTS MIGRATION

db.exec(`
  CREATE TABLE IF NOT EXISTS identity_access_grants (
    id TEXT PRIMARY KEY,
    identity_id TEXT NOT NULL,
    owner_account_id TEXT NOT NULL,
    authorized_account_id TEXT NOT NULL,
    scope TEXT NOT NULL
      CHECK (scope IN ('profile_read')),
    created_at TEXT NOT NULL,
    revoked_at TEXT,

    FOREIGN KEY (identity_id)
      REFERENCES identities(id)
      ON DELETE RESTRICT,

    FOREIGN KEY (owner_account_id)
      REFERENCES user_accounts(id)
      ON DELETE RESTRICT,

    FOREIGN KEY (authorized_account_id)
      REFERENCES user_accounts(id)
      ON DELETE RESTRICT,

    CHECK (owner_account_id <> authorized_account_id)
  );

  CREATE TABLE IF NOT EXISTS identity_access_audit_records (
    id TEXT PRIMARY KEY,
    grant_id TEXT NOT NULL,
    action TEXT NOT NULL
      CHECK (action IN ('access_granted', 'access_revoked')),
    actor_account_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    timestamp TEXT NOT NULL,

    FOREIGN KEY (grant_id)
      REFERENCES identity_access_grants(id)
      ON DELETE RESTRICT,

    FOREIGN KEY (actor_account_id)
      REFERENCES user_accounts(id)
      ON DELETE RESTRICT
  );

  CREATE INDEX IF NOT EXISTS idx_access_grants_identity
    ON identity_access_grants(identity_id);

  CREATE INDEX IF NOT EXISTS idx_access_grants_authorized_account
    ON identity_access_grants(authorized_account_id);

  CREATE INDEX IF NOT EXISTS idx_access_audit_grant
    ON identity_access_audit_records(grant_id);

  CREATE UNIQUE INDEX IF NOT EXISTS idx_access_grants_active_unique
    ON identity_access_grants(identity_id, authorized_account_id, scope)
    WHERE revoked_at IS NULL;
`);
// CONTACT VERIFICATION CHALLENGES MIGRATION

db.exec(`
  CREATE TABLE IF NOT EXISTS contact_verification_challenges (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    channel TEXT NOT NULL
      CHECK (channel IN ('email', 'sms')),
    contact_value TEXT NOT NULL,
    secret_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    failed_attempts INTEGER NOT NULL DEFAULT 0
      CHECK (failed_attempts >= 0),

    FOREIGN KEY (account_id)
      REFERENCES user_accounts(id)
      ON DELETE RESTRICT
  );

  CREATE INDEX IF NOT EXISTS idx_contact_challenges_account
    ON contact_verification_challenges(account_id);

  CREATE INDEX IF NOT EXISTS idx_contact_challenges_expiration
    ON contact_verification_challenges(expires_at);

  CREATE UNIQUE INDEX IF NOT EXISTS
    idx_contact_challenges_unconsumed
    ON contact_verification_challenges(account_id, channel)
    WHERE consumed_at IS NULL;
`);
// ACCOUNT CONTACT MIGRATION

db.exec("BEGIN IMMEDIATE;");

try {
  const accountColumns = db.prepare(
    "PRAGMA table_info(user_accounts)"
  ).all() as Array<{ name: string; notnull: number }>;

  const emailColumn = accountColumns.find(
    column => column.name === "email"
  );

  if (!emailColumn || emailColumn.notnull === 1) {
    throw new Error(
      "Account contact migration requires an existing nullable email column. No migration changes committed."
    );
  }

  if (!accountColumns.some(column => column.name === "phone_e164")) {
    db.exec("ALTER TABLE user_accounts ADD COLUMN phone_e164 TEXT");
  }

  if (!accountColumns.some(column => column.name === "phone_verified_at")) {
    db.exec("ALTER TABLE user_accounts ADD COLUMN phone_verified_at TEXT");
  }

  if (!accountColumns.some(column => column.name === "registration_version")) {
    db.exec(`
      ALTER TABLE user_accounts
      ADD COLUMN registration_version INTEGER NOT NULL DEFAULT 1
      CHECK (registration_version IN (1, 2))
    `);
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      idx_user_accounts_phone_e164_unique
      ON user_accounts(phone_e164)
      WHERE phone_e164 IS NOT NULL
  `);

  const foreignKeyErrors = db.prepare(
    "PRAGMA foreign_key_check"
  ).all();

  if (foreignKeyErrors.length > 0) {
    throw new Error("Account contact migration foreign key check failed.");
  }

  db.exec("COMMIT;");
} catch (error) {
  db.exec("ROLLBACK;");
  throw error;
}
// ACCOUNT SECURITY AUDIT MIGRATION

db.exec(`
  CREATE TABLE IF NOT EXISTS account_security_audit_records (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,

    event_type TEXT NOT NULL CHECK (
      event_type IN (
        'verification_requested',
        'verification_succeeded',
        'verification_failed',
        'verification_delivery_failed'
      )
    ),

    channel TEXT CHECK (
      channel IS NULL OR channel IN ('email', 'sms')
    ),

    created_at TEXT NOT NULL,
    details TEXT,

    FOREIGN KEY (account_id)
      REFERENCES user_accounts(id)
      ON DELETE RESTRICT
  );

  CREATE INDEX IF NOT EXISTS
    idx_account_security_audit_account
    ON account_security_audit_records(account_id, created_at);

  CREATE INDEX IF NOT EXISTS
    idx_account_security_audit_event
    ON account_security_audit_records(event_type, created_at);
`);
// IDENTITY ACCESS EVENTS MIGRATION

db.exec(`
  CREATE TABLE IF NOT EXISTS identity_access_events (
    id TEXT PRIMARY KEY,
    identity_id TEXT,
    actor_account_id TEXT,

    event_type TEXT NOT NULL
      CHECK (event_type IN ('identity_view')),

    decision TEXT NOT NULL
      CHECK (decision IN ('allowed', 'denied')),

    access_basis TEXT NOT NULL
      CHECK (access_basis IN ('public', 'owner', 'active_grant', 'none')),

    request_id TEXT NOT NULL,
    created_at TEXT NOT NULL,

    CHECK (
      (decision = 'allowed' AND access_basis IN ('public', 'owner', 'active_grant'))
      OR
      (decision = 'denied' AND access_basis = 'none')
    ),

    FOREIGN KEY (identity_id)
      REFERENCES identities(id)
      ON DELETE SET NULL,

    FOREIGN KEY (actor_account_id)
      REFERENCES user_accounts(id)
      ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_identity_access_events_identity
    ON identity_access_events(identity_id, created_at);

  CREATE INDEX IF NOT EXISTS idx_identity_access_events_actor
    ON identity_access_events(actor_account_id, created_at);

  CREATE INDEX IF NOT EXISTS idx_identity_access_events_decision
    ON identity_access_events(decision, created_at);
`);

// MSME BUSINESS PROFILES MIGRATION

db.exec("BEGIN IMMEDIATE;");

try {
  const identityEntityTypeColumn = db.prepare(
    "PRAGMA table_info(identities)"
  ).all() as Array<{ name: string }>;

  if (!identityEntityTypeColumn.some(
    column => column.name === "entity_type"
  )) {
    db.exec(`
      ALTER TABLE identities
      ADD COLUMN entity_type TEXT NOT NULL DEFAULT 'individual'
      CHECK (entity_type IN ('individual', 'business'))
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS business_profiles (
      identity_id TEXT PRIMARY KEY,

      business_name TEXT NOT NULL,
      business_activity TEXT NOT NULL,
      business_type TEXT NOT NULL,
      business_size TEXT NOT NULL
        CHECK (business_size IN ('micro', 'small', 'medium')),

      business_location TEXT NOT NULL,

      registration_language TEXT NOT NULL
        CHECK (registration_language IN ('en', 'fil')),

      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,

      FOREIGN KEY (identity_id)
        REFERENCES identities(id)
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_business_profiles_name
      ON business_profiles(business_name);

    CREATE TRIGGER IF NOT EXISTS
      trg_business_profile_requires_business_identity
    BEFORE INSERT ON business_profiles
    FOR EACH ROW
    WHEN (
      SELECT entity_type
      FROM identities
      WHERE id = NEW.identity_id
    ) IS NOT 'business'
    BEGIN
      SELECT RAISE(
        ABORT,
        'Business profile requires a business identity.'
      );
    END;

    CREATE TRIGGER IF NOT EXISTS
      trg_business_identity_type_protection
    BEFORE UPDATE OF entity_type ON identities
    FOR EACH ROW
    WHEN NEW.entity_type != 'business'
      AND EXISTS (
        SELECT 1
        FROM business_profiles
        WHERE identity_id = OLD.id
      )
    BEGIN
      SELECT RAISE(
        ABORT,
        'Cannot change an identity with a business profile to individual.'
      );
    END;
  `);

  const foreignKeyErrors = db.prepare(
    "PRAGMA foreign_key_check"
  ).all();

  if (foreignKeyErrors.length > 0) {
    throw new Error("MSME migration foreign key check failed.");
  }

  db.exec("COMMIT;");
} catch (error) {
  db.exec("ROLLBACK;");
  throw error;
}
migrateStatusConstraints(db);
db.exec(QUEUE_SCHEMA);
db.exec(BUSINESS_SCHEMA);

console.log("SQLite database initialized:", databasePath);

