// Appointment and job-request rules. Times are Philippine local 'YYYY-MM-DD HH:MM'.
import type { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID } from "node:crypto";
import { BusinessError, getMode } from "./business.js";
import { localTime } from "./queue.js";

export type Booking = {
  id: string;
  identity_id: string;
  kind: "appointment" | "job";
  customer_name: string;
  contact: string;
  channel: string;
  starts_at: string | null;
  details: string | null;
  status: string;
  public_token: string;
};

const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const clock = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

function duration(db: DatabaseSync, identityId: string, serviceId: string): number {
  const service = db.prepare("SELECT duration_minutes AS d FROM business_services WHERE id = ? AND identity_id = ?")
    .get(serviceId, identityId) as { d: number } | undefined;
  if (!service) throw new BusinessError(404, "Service not found.");
  return service.d;
}

export function freeSlots(db: DatabaseSync, identityId: string, serviceId: string, date: string, now = new Date()): string[] {
  const length = duration(db, identityId, serviceId);
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const hours = db.prepare("SELECT opens, closes FROM business_hours WHERE identity_id = ? AND weekday = ?")
    .get(identityId, weekday) as { opens: string; closes: string } | undefined;
  if (!hours) return [];

  const taken = db.prepare(
    `SELECT b.starts_at, s.duration_minutes AS d FROM bookings b JOIN business_services s ON s.id = b.service_id
     WHERE b.identity_id = ? AND b.kind = 'appointment' AND b.status IN ('requested', 'confirmed')
       AND substr(b.starts_at, 1, 10) = ?`
  ).all(identityId, date) as unknown as Array<{ starts_at: string; d: number }>;

  const today = localTime(now);
  const slots: string[] = [];
  for (let start = minutes(hours.opens); start + length <= minutes(hours.closes); start += length) {
    if (date < today.date || (date === today.date && start <= minutes(today.time))) continue;
    const overlaps = taken.some(t => {
      const from = minutes(t.starts_at.slice(11));
      return start < from + t.d && from < start + length;
    });
    if (!overlaps) slots.push(clock(start));
  }
  return slots;
}

// The next days that still have a free slot.
export function openDates(db: DatabaseSync, identityId: string, serviceId: string, now = new Date(), limit = 5): string[] {
  const dates: string[] = [];
  for (let i = 0; i < 30 && dates.length < limit; i++) {
    const { date } = localTime(new Date(now.getTime() + i * 86_400_000));
    if (freeSlots(db, identityId, serviceId, date, now).length > 0) dates.push(date);
  }
  return dates;
}

export function createBooking(
  db: DatabaseSync,
  identityId: string,
  input: {
    serviceId: string; customerName: string; contact: string; channel: string;
    date?: string; time?: string; details?: string;
  },
  now = new Date()
) {
  const mode = getMode(db, identityId);
  if (mode === "queue") throw new BusinessError(409, "This business uses a queue, not bookings.");
  const name = input.customerName.trim();
  const details = input.details?.trim() || null;
  if (!name || name.length > 100) throw new BusinessError(400, "Customer name is required.");
  if (!input.contact || input.contact.length > 200) throw new BusinessError(400, "A contact is required.");
  if (mode === "job" && (!details || details.length > 500)) {
    throw new BusinessError(400, "Describe the job and address (500 characters at most).");
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    duration(db, identityId, input.serviceId);
    let startsAt: string | null = null;
    if (mode === "appointment") {
      const date = input.date ?? "";
      const time = input.time ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !freeSlots(db, identityId, input.serviceId, date, now).includes(time)) {
        throw new BusinessError(409, "That time is no longer available.");
      }
      startsAt = `${date} ${time}`;
    }
    const token = randomBytes(16).toString("hex");
    db.prepare(
      `INSERT INTO bookings (id, identity_id, service_id, kind, customer_name, contact, channel, starts_at, details, public_token, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(randomUUID(), identityId, input.serviceId, mode, name, input.contact, input.channel, startsAt, details, token, now.toISOString());
    db.exec("COMMIT");
    return { token, startsAt };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function bookingByToken(db: DatabaseSync, token: string): Booking | undefined {
  return db.prepare("SELECT * FROM bookings WHERE public_token = ?").get(token) as unknown as Booking | undefined;
}

export function cancelBooking(db: DatabaseSync, token: string) {
  const result = db.prepare("UPDATE bookings SET status = 'cancelled' WHERE public_token = ? AND status IN ('requested', 'confirmed')")
    .run(token);
  if (Number(result.changes) !== 1) throw new BusinessError(409, "This booking can no longer be cancelled.");
}

export function listBookings(db: DatabaseSync, identityId: string) {
  return db.prepare(
    `SELECT b.id, b.kind, b.customer_name AS name, b.channel, b.starts_at AS startsAt, b.details, b.status, s.name AS service
     FROM bookings b JOIN business_services s ON s.id = b.service_id
     WHERE b.identity_id = ?
     ORDER BY CASE b.status WHEN 'requested' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END, b.starts_at, b.created_at
     LIMIT 100`
  ).all(identityId);
}

// Staff decisions. Confirming a job needs the agreed schedule or quote.
export function decideBooking(
  db: DatabaseSync, identityId: string, bookingId: string, action: string, note = "", now = new Date()
) {
  const booking = db.prepare("SELECT * FROM bookings WHERE id = ? AND identity_id = ?")
    .get(bookingId, identityId) as unknown as Booking | undefined;
  if (!booking) throw new BusinessError(404, "Booking not found.");

  const allowed: Record<string, { from: string[]; to: string }> = {
    confirm: { from: ["requested"], to: "confirmed" },
    decline: { from: ["requested"], to: "declined" },
    done: { from: ["confirmed"], to: "done" }
  };
  const rule = allowed[action];
  if (!rule || !rule.from.includes(booking.status)) throw new BusinessError(409, "That action is not possible now.");
  const text = note.trim().slice(0, 300);
  if (action === "confirm" && booking.kind === "job" && !text) {
    throw new BusinessError(400, "Enter the schedule or price you agreed.");
  }

  db.prepare("UPDATE bookings SET status = ? WHERE id = ?").run(rule.to, booking.id);
  if (action !== "done") {
    const when = booking.starts_at ? ` (${booking.starts_at})` : "";
    const message = action === "confirm"
      ? `Kumpirmado na po ang inyong booking${when}.${text ? ` ${text}` : ""}`
      : `Paumanhin, hindi po matatanggap ang inyong booking${when}.${text ? ` ${text}` : ""}`;
    db.prepare("INSERT INTO booking_notifications (id, booking_id, channel, contact, message, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), booking.id, booking.channel, booking.contact, message, now.toISOString());
  }
  return { status: rule.to };
}
