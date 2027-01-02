export const BUSINESS_SCHEMA = `
  -- How a business takes bookings. No row means 'queue'.
  CREATE TABLE IF NOT EXISTS business_settings (
    identity_id TEXT PRIMARY KEY REFERENCES identities(id),
    mode TEXT NOT NULL DEFAULT 'queue' CHECK (mode IN ('queue', 'appointment', 'job'))
  );

  -- Staff accounts. The owner stays in identity_ownership.
  CREATE TABLE IF NOT EXISTS business_members (
    identity_id TEXT NOT NULL REFERENCES identities(id),
    account_id TEXT NOT NULL REFERENCES user_accounts(id),
    created_at TEXT NOT NULL,
    PRIMARY KEY (identity_id, account_id)
  );

  -- Appointments (fixed time) and job requests (time set by the business).
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    identity_id TEXT NOT NULL REFERENCES identities(id),
    service_id TEXT NOT NULL REFERENCES business_services(id),
    kind TEXT NOT NULL CHECK (kind IN ('appointment', 'job')),
    customer_name TEXT NOT NULL,
    contact TEXT NOT NULL,
    channel TEXT NOT NULL CHECK (channel IN ('web', 'messenger', 'viber', 'phone', 'sms', 'walk_in')),
    starts_at TEXT,
    details TEXT,
    status TEXT NOT NULL DEFAULT 'requested'
      CHECK (status IN ('requested', 'confirmed', 'done', 'cancelled', 'declined')),
    public_token TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_bookings_business ON bookings(identity_id, status, starts_at);

  CREATE TABLE IF NOT EXISTS booking_notifications (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL REFERENCES bookings(id),
    channel TEXT NOT NULL,
    contact TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    sent_at TEXT
  );
`;
