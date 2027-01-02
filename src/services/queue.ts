// Booking engine for the queue mode. HTTP routes and the voice/chat agent
// should both call these functions so the rules live in one place.
import type { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID } from "node:crypto";

export class QueueError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const CHANNELS = ["walk_in", "messenger", "viber", "phone", "sms", "web"] as const;
export type Channel = (typeof CHANNELS)[number];

type Ticket = {
  id: string;
  identity_id: string;
  service_date: string;
  number: number;
  position: number;
  contact: string | null;
  channel: Channel;
  notify_ahead: number;
  status: string;
  skips: number;
  public_token: string;
  notified_at: string | null;
};

// Philippine time is UTC+8 all year.
export function localTime(now: Date): { date: string; time: string; weekday: number } {
  const shifted = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const iso = shifted.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16), weekday: shifted.getUTCDay() };
}

function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function assertNotifyAhead(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 50) {
    throw new QueueError(400, "notifyAhead must be a whole number from 0 to 50.");
  }
}

export function addService(
  db: DatabaseSync,
  identityId: string,
  input: { name: string; durationMinutes: number; priceCentavos?: number | null }
) {
  const name = input.name.trim();
  const price = input.priceCentavos ?? null;
  if (!name || name.length > 100) throw new QueueError(400, "Service name is required (100 characters at most).");
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 1 || input.durationMinutes > 480) {
    throw new QueueError(400, "Duration must be 1 to 480 minutes.");
  }
  if (price !== null && (!Number.isInteger(price) || price < 0)) {
    throw new QueueError(400, "Price must be a whole number of centavos.");
  }
  const id = randomUUID();
  db.prepare(
    "INSERT INTO business_services VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, identityId, name, input.durationMinutes, price, new Date().toISOString());
  return { id, name, durationMinutes: input.durationMinutes, priceCentavos: price };
}

export function setHours(
  db: DatabaseSync,
  identityId: string,
  days: Array<{ weekday: number; opens: string; closes: string }>
): void {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  const seen = new Set<number>();
  for (const day of days) {
    if (
      !Number.isInteger(day?.weekday) || day.weekday < 0 || day.weekday > 6 || seen.has(day.weekday) ||
      !clock.test(day.opens) || !clock.test(day.closes) || day.opens >= day.closes
    ) {
      throw new QueueError(400, "Each day needs a unique weekday (0=Sunday) and opens before closes, as HH:MM.");
    }
    seen.add(day.weekday);
  }
  transaction(db, () => {
    db.prepare("DELETE FROM business_hours WHERE identity_id = ?").run(identityId);
    const insert = db.prepare("INSERT INTO business_hours VALUES (?, ?, ?, ?)");
    for (const day of days) insert.run(identityId, day.weekday, day.opens, day.closes);
  });
}

function waitingList(db: DatabaseSync, identityId: string, date: string): Ticket[] {
  return db.prepare(
    `SELECT * FROM queue_tickets
     WHERE identity_id = ? AND service_date = ? AND status = 'waiting'
     ORDER BY position, number`
  ).all(identityId, date) as unknown as Ticket[];
}

function servingCount(db: DatabaseSync, identityId: string, date: string): number {
  return (db.prepare(
    "SELECT COUNT(*) AS n FROM queue_tickets WHERE identity_id = ? AND service_date = ? AND status = 'serving'"
  ).get(identityId, date) as { n: number }).n;
}

// Queue one alert for each waiting ticket that has reached its chosen threshold.
function queueAlerts(db: DatabaseSync, identityId: string, date: string, now: Date): void {
  const serving = servingCount(db, identityId, date);
  waitingList(db, identityId, date).forEach((ticket, index) => {
    const ahead = index + serving;
    if (ticket.notified_at || !ticket.contact || ticket.channel === "walk_in" || ahead > ticket.notify_ahead) return;
    db.prepare("INSERT INTO queue_notifications (id, ticket_id, channel, contact, message, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), ticket.id, ticket.channel, ticket.contact,
        `Queue number ${ticket.number}: ${ahead === 0 ? "you are next" : `${ahead} ahead of you`}.`,
        now.toISOString());
    db.prepare("UPDATE queue_tickets SET notified_at = ? WHERE id = ?").run(now.toISOString(), ticket.id);
  });
}

export function issueTicket(
  db: DatabaseSync,
  identityId: string,
  input: { serviceId: string; customerName: string; channel: Channel; contact?: string | null; notifyAhead?: number },
  now = new Date()
) {
  const name = input.customerName.trim();
  const contact = input.contact?.trim() || null;
  const notifyAhead = input.notifyAhead ?? 3;
  if (!name || name.length > 100) throw new QueueError(400, "Customer name is required (100 characters at most).");
  if (!CHANNELS.includes(input.channel)) throw new QueueError(400, "Unknown channel.");
  if (input.channel !== "walk_in" && !contact) throw new QueueError(400, "A contact is required for remote bookings.");
  if (contact && contact.length > 200) throw new QueueError(400, "Contact is too long.");
  assertNotifyAhead(notifyAhead);

  const { date, time, weekday } = localTime(now);

  return transaction(db, () => {
    const service = db.prepare("SELECT id FROM business_services WHERE id = ? AND identity_id = ?")
      .get(input.serviceId, identityId);
    if (!service) throw new QueueError(404, "Service not found.");

    const hours = db.prepare("SELECT closes FROM business_hours WHERE identity_id = ? AND weekday = ?")
      .get(identityId, weekday) as { closes: string } | undefined;
    if (!hours || time >= hours.closes) throw new QueueError(409, "The business is closed for today.");

    // A repeated call or message returns the existing number.
    if (contact) {
      const existing = db.prepare(
        `SELECT public_token, number FROM queue_tickets
         WHERE identity_id = ? AND service_date = ? AND contact = ? AND customer_name = ?
           AND status IN ('waiting', 'serving')`
      ).get(identityId, date, contact, name) as { public_token: string; number: number } | undefined;
      if (existing) return { token: existing.public_token, number: existing.number, existing: true };
    }

    const { next } = db.prepare(
      "SELECT COALESCE(MAX(number), 0) + 1 AS next FROM queue_tickets WHERE identity_id = ? AND service_date = ?"
    ).get(identityId, date) as { next: number };
    const { last } = db.prepare(
      "SELECT COALESCE(MAX(position), 0) + 1 AS last FROM queue_tickets WHERE identity_id = ? AND service_date = ?"
    ).get(identityId, date) as { last: number };

    const token = randomBytes(16).toString("hex");
    db.prepare(
      `INSERT INTO queue_tickets (id, identity_id, service_id, service_date, number, position,
        customer_name, contact, channel, notify_ahead, public_token, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(randomUUID(), identityId, input.serviceId, date, next, last, name, contact,
      input.channel, notifyAhead, token, now.toISOString());

    queueAlerts(db, identityId, date, now);
    return { token, number: next, existing: false };
  });
}

// "Next": finish whoever is being served and call the next number.
export function callNext(db: DatabaseSync, identityId: string, now = new Date()) {
  const { date } = localTime(now);
  return transaction(db, () => {
    db.prepare("UPDATE queue_tickets SET status = 'done' WHERE identity_id = ? AND service_date = ? AND status = 'serving'")
      .run(identityId, date);
    const next = waitingList(db, identityId, date)[0];
    if (next) db.prepare("UPDATE queue_tickets SET status = 'serving' WHERE id = ?").run(next.id);
    queueAlerts(db, identityId, date, now);
    return { serving: next?.number ?? null };
  });
}

// Called but absent: first time, move down two places; second time, mark no-show.
export function markAbsent(db: DatabaseSync, identityId: string, now = new Date()) {
  const { date } = localTime(now);
  return transaction(db, () => {
    const current = db.prepare(
      "SELECT * FROM queue_tickets WHERE identity_id = ? AND service_date = ? AND status = 'serving'"
    ).get(identityId, date) as unknown as Ticket | undefined;
    if (!current) throw new QueueError(409, "No one is currently being served.");

    if (current.skips > 0) {
      db.prepare("UPDATE queue_tickets SET status = 'no_show' WHERE id = ?").run(current.id);
    } else {
      const order = waitingList(db, identityId, date);
      order.splice(Math.min(2, order.length), 0, current);
      const update = db.prepare("UPDATE queue_tickets SET position = ? WHERE id = ?");
      const start = Math.min(current.position, ...order.map(t => t.position));
      order.forEach((ticket, index) => update.run(start + index, ticket.id));
      db.prepare("UPDATE queue_tickets SET status = 'waiting', skips = skips + 1, notified_at = NULL WHERE id = ?")
        .run(current.id);
    }
    queueAlerts(db, identityId, date, now);
    return { number: current.number, status: current.skips > 0 ? "no_show" : "moved_back" };
  });
}

function findByToken(db: DatabaseSync, token: string): Ticket {
  const ticket = db.prepare("SELECT * FROM queue_tickets WHERE public_token = ?")
    .get(token) as unknown as Ticket | undefined;
  if (!ticket) throw new QueueError(404, "Ticket not found.");
  return ticket;
}

// Public view: numbers only, no names or contacts.
export function ticketStatus(db: DatabaseSync, token: string, now = new Date()) {
  const ticket = findByToken(db, token);
  const { date } = localTime(now);
  const expired = ticket.service_date !== date && (ticket.status === "waiting" || ticket.status === "serving");
  const base = { number: ticket.number, status: expired ? "expired" : ticket.status, notifyAhead: ticket.notify_ahead };
  if (expired || ticket.status !== "waiting") return { ...base, ahead: 0, estimatedMinutes: 0 };

  const index = waitingList(db, ticket.identity_id, date).findIndex(t => t.id === ticket.id);
  const { minutes } = db.prepare(
    `SELECT COALESCE(SUM(s.duration_minutes), 0) AS minutes
     FROM queue_tickets t JOIN business_services s ON s.id = t.service_id
     WHERE t.identity_id = ? AND t.service_date = ?
       AND (t.status = 'serving' OR (t.status = 'waiting' AND (t.position < ? OR (t.position = ? AND t.number < ?))))`
  ).get(ticket.identity_id, date, ticket.position, ticket.position, ticket.number) as { minutes: number };

  return { ...base, ahead: index + servingCount(db, ticket.identity_id, date), estimatedMinutes: minutes };
}

export function setNotifyAhead(db: DatabaseSync, token: string, notifyAhead: number, now = new Date()) {
  assertNotifyAhead(notifyAhead);
  transaction(db, () => {
    const ticket = findByToken(db, token);
    db.prepare("UPDATE queue_tickets SET notify_ahead = ? WHERE id = ?").run(notifyAhead, ticket.id);
    queueAlerts(db, ticket.identity_id, localTime(now).date, now);
  });
  return ticketStatus(db, token, now);
}

export function cancelTicket(db: DatabaseSync, token: string, now = new Date()) {
  transaction(db, () => {
    const ticket = findByToken(db, token);
    if (ticket.status !== "waiting") throw new QueueError(409, "Only a waiting ticket can be cancelled.");
    db.prepare("UPDATE queue_tickets SET status = 'cancelled' WHERE id = ?").run(ticket.id);
    queueAlerts(db, ticket.identity_id, localTime(now).date, now);
  });
  return { status: "cancelled" };
}

// Staff view for one business: today's tickets with names, plus its services.
export function todayQueue(db: DatabaseSync, identityId: string, now = new Date()) {
  const { date } = localTime(now);
  const tickets = db.prepare(
    `SELECT t.number, t.customer_name AS name, t.channel, t.status, s.name AS service
     FROM queue_tickets t JOIN business_services s ON s.id = t.service_id
     WHERE t.identity_id = ? AND t.service_date = ?
     ORDER BY CASE t.status WHEN 'serving' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END, t.position, t.number`
  ).all(identityId, date);
  const services = db.prepare(
    "SELECT id, name FROM business_services WHERE identity_id = ? ORDER BY created_at, name"
  ).all(identityId);
  return { date, tickets, services };
}
