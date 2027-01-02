export const QUEUE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS business_services (
    id TEXT PRIMARY KEY,
    identity_id TEXT NOT NULL REFERENCES identities(id),
    name TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 480),
    price_centavos INTEGER CHECK (price_centavos >= 0),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS business_hours (
    identity_id TEXT NOT NULL REFERENCES identities(id),
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    opens TEXT NOT NULL,
    closes TEXT NOT NULL,
    PRIMARY KEY (identity_id, weekday)
  );

  CREATE TABLE IF NOT EXISTS queue_tickets (
    id TEXT PRIMARY KEY,
    identity_id TEXT NOT NULL REFERENCES identities(id),
    service_id TEXT NOT NULL REFERENCES business_services(id),
    service_date TEXT NOT NULL,
    number INTEGER NOT NULL,
    position INTEGER NOT NULL,
    customer_name TEXT NOT NULL,
    contact TEXT,
    channel TEXT NOT NULL
      CHECK (channel IN ('walk_in', 'messenger', 'viber', 'phone', 'sms', 'web')),
    notify_ahead INTEGER NOT NULL DEFAULT 3 CHECK (notify_ahead BETWEEN 0 AND 50),
    status TEXT NOT NULL DEFAULT 'waiting'
      CHECK (status IN ('waiting', 'serving', 'done', 'cancelled', 'no_show')),
    skips INTEGER NOT NULL DEFAULT 0,
    public_token TEXT NOT NULL UNIQUE,
    notified_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (identity_id, service_date, number)
  );

  CREATE INDEX IF NOT EXISTS idx_queue_day
    ON queue_tickets(identity_id, service_date, status, position);

  -- Outbox: a channel worker sends these and sets sent_at.
  CREATE TABLE IF NOT EXISTS queue_notifications (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL REFERENCES queue_tickets(id),
    channel TEXT NOT NULL,
    contact TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    sent_at TEXT
  );
`;
