// Menu-style chat bot for web chat and Messenger. Booking rules live in
// queue.ts and bookings.ts. Pass businessId "all" to let customers choose.
import type { DatabaseSync } from "node:sqlite";
import { QueueError, issueTicket, ticketStatus, cancelTicket } from "./queue.js";
import { BusinessError, directory, getMode, type Mode } from "./business.js";
import { bookingByToken, cancelBooking, createBooking, freeSlots, openDates } from "./bookings.js";

type Step = "pick" | "menu" | "service" | "date" | "time" | "details" | "name" | "notify";

type Session = {
  step: Step;
  businessId?: string;
  serviceId?: string;
  date?: string;
  time?: string;
  details?: string;
  name?: string;
  // The customer's latest ticket or booking in this chat.
  last?: { kind: "ticket" | "booking"; token: string };
};

export type Sessions = Map<string, Session>;

type Service = { id: string; name: string; price_centavos: number | null };

const numbered = (title: string, items: string[]) => [title, ...items.map((item, i) => `${i + 1}. ${item}`)].join("\n");
const pickFrom = <T>(list: T[], text: string): T | undefined => (/^\d+$/.test(text) ? list[Number(text) - 1] : undefined);

const FIRST: Record<Mode, string> = {
  queue: "Kumuha ng queue number",
  appointment: "Mag-schedule ng appointment",
  job: "Humiling ng serbisyo"
};

function menu(db: DatabaseSync, businessId: string, multi: boolean): string {
  return [
    "Kumusta! Ano po ang kailangan ninyo?",
    `1. ${FIRST[getMode(db, businessId)]}`,
    "2. Tingnan ang status",
    "3. I-cancel",
    multi ? "(Reply 0 to choose another business.)" : "(Reply 0 anytime to return here.)"
  ].join("\n");
}

function services(db: DatabaseSync, businessId: string): Service[] {
  return db.prepare(
    "SELECT id, name, price_centavos FROM business_services WHERE identity_id = ? ORDER BY created_at, name"
  ).all(businessId) as unknown as Service[];
}

const serviceMenu = (list: Service[]) => numbered("Anong serbisyo po?", list.map(s =>
  `${s.name}${s.price_centavos === null ? "" : ` (PHP ${(s.price_centavos / 100).toFixed(2)})`}`));

function status(db: DatabaseSync, last: NonNullable<Session["last"]>, now: Date): string {
  if (last.kind === "ticket") {
    const t = ticketStatus(db, last.token, now);
    if (t.status === "waiting") return `Number ${t.number}: ${t.ahead} pa ang nauuna, mga ${t.estimatedMinutes} minuto.`;
    const label: Record<string, string> = {
      serving: "kayo na po ang tinatawag", done: "tapos na", cancelled: "na-cancel",
      no_show: "hindi po kayo dumating", expired: "lumipas na ang araw"
    };
    return `Number ${t.number}: ${label[t.status] ?? t.status}.`;
  }
  const b = bookingByToken(db, last.token);
  if (!b) return "Walang nakitang booking.";
  const label: Record<string, string> = {
    requested: "hinihintay ang kumpirmasyon", confirmed: "kumpirmado", done: "tapos na",
    cancelled: "na-cancel", declined: "hindi natanggap"
  };
  return `Booking${b.starts_at ? ` ${b.starts_at}` : ""}: ${label[b.status] ?? b.status}.`;
}

export function reply(
  db: DatabaseSync,
  sessions: Sessions,
  businessId: string,
  sessionId: string,
  input: string,
  now = new Date(),
  who: { channel: "web" | "messenger"; contact: string } = { channel: "web", contact: `chat:${sessionId}` }
): string {
  const multi = businessId === "all";
  const text = input.trim();
  const lower = text.toLowerCase();
  const session: Session = sessions.get(sessionId) ?? { step: multi ? "pick" : "menu" };
  sessions.set(sessionId, session);
  if (!multi) session.businessId = businessId;

  const chooser = () => {
    const list = directory(db);
    session.step = "pick";
    return list.length ? numbered("Kumusta! Saan po kayo magbu-book?", list.map(b => b.name))
      : "Wala pang negosyong tumatanggap ng booking.";
  };

  const reset = ["menu", "hi", "hello"].includes(lower) || (text === "0" && session.step !== "notify");
  if (reset) {
    if (multi && (session.step === "menu" || session.step === "pick" || !session.businessId)) return chooser();
    session.step = "menu";
    return menu(db, session.businessId ?? businessId, multi);
  }

  try {
    if (session.step === "pick") {
      const chosen = pickFrom(directory(db), text);
      if (!chosen) return chooser();
      session.businessId = chosen.id;
      session.step = "menu";
      return `${chosen.name}\n${menu(db, chosen.id, multi)}`;
    }

    const business = session.businessId ?? businessId;
    const mode = getMode(db, business);

    if (session.step === "menu") {
      if (text === "1") {
        const list = services(db, business);
        if (list.length === 0) return "Wala pang serbisyo ang negosyong ito.";
        session.step = "service";
        return serviceMenu(list);
      }
      if (text === "2" || text === "3") {
        if (!session.last) return "Wala pa po kayong booking sa chat na ito. Reply 1 para magsimula.";
        if (text === "2") return status(db, session.last, now);
        if (session.last.kind === "ticket") cancelTicket(db, session.last.token, now);
        else cancelBooking(db, session.last.token);
        delete session.last;
        return "Na-cancel na po.";
      }
      return menu(db, business, multi);
    }

    if (session.step === "service") {
      const list = services(db, business);
      const chosen = pickFrom(list, text);
      if (!chosen) return serviceMenu(list);
      session.serviceId = chosen.id;
      if (mode === "appointment") {
        const dates = openDates(db, business, chosen.id, now);
        if (!dates.length) { session.step = "menu"; return "Wala pong bakanteng schedule sa ngayon."; }
        session.step = "date";
        return numbered("Anong araw po?", dates);
      }
      if (mode === "job") {
        session.step = "details";
        return "Ano po ang problema at saan ang address?";
      }
      session.step = "name";
      return "Ano po ang pangalan ng pasyente o customer?";
    }

    if (session.step === "date") {
      const dates = openDates(db, business, session.serviceId ?? "", now);
      const date = pickFrom(dates, text);
      if (!date) return numbered("Anong araw po?", dates);
      session.date = date;
      session.step = "time";
      return numbered("Anong oras po?", freeSlots(db, business, session.serviceId ?? "", date, now));
    }

    if (session.step === "time") {
      const slots = freeSlots(db, business, session.serviceId ?? "", session.date ?? "", now);
      const time = pickFrom(slots, text);
      if (!time) return numbered("Anong oras po?", slots);
      session.time = time;
      session.step = "name";
      return "Ano po ang inyong pangalan?";
    }

    if (session.step === "details") {
      if (text.length < 5) return "Pakilagay po ang problema at address.";
      session.details = text;
      session.step = "name";
      return "Ano po ang inyong pangalan?";
    }

    if (session.step === "name") {
      if (!text || text.length > 100) return "Pakilagay po ang pangalan.";
      session.name = text;
      if (mode === "queue") {
        session.step = "notify";
        return "Ilang tao bago kayo gusto ninyong maabisuhan? (hal. 3 o 5)";
      }
      const booking = createBooking(db, business, {
        serviceId: session.serviceId ?? "", customerName: text, contact: who.contact, channel: who.channel,
        ...(session.date ? { date: session.date } : {}),
        ...(session.time ? { time: session.time } : {}),
        ...(session.details ? { details: session.details } : {})
      }, now);
      session.last = { kind: "booking", token: booking.token };
      session.step = "menu";
      return `Natanggap na po ang request${booking.startsAt ? ` para sa ${booking.startsAt}` : ""}. ` +
        "Aabisuhan namin kayo kapag nakumpirma na.\nReply 2 para tingnan ang status.";
    }

    if (!/^\d+$/.test(text) || Number(text) > 50) return "Numero po mula 0 hanggang 50.";
    const ticket = issueTicket(db, business, {
      serviceId: session.serviceId ?? "", customerName: session.name ?? "",
      channel: who.channel, contact: who.contact, notifyAhead: Number(text)
    }, now);
    session.last = { kind: "ticket", token: ticket.token };
    session.step = "menu";
    const t = ticketStatus(db, ticket.token, now);
    return `${ticket.existing ? "May number na po kayo" : "Ayos na po"}! Queue number: ${ticket.number}. ` +
      `${t.ahead} ang nauuna, mga ${t.estimatedMinutes} minuto.\nReply 2 para tingnan ang pila.`;
  } catch (error) {
    session.step = "menu";
    if (error instanceof QueueError || error instanceof BusinessError) return `Paumanhin: ${error.message}`;
    throw error;
  }
}

// Returns unsent alerts for this chat and marks them sent.
export function takeAlerts(db: DatabaseSync, sessionId: string, now = new Date()): string[] {
  const messages: string[] = [];
  for (const table of ["queue_notifications", "booking_notifications"]) {
    const rows = db.prepare(`SELECT id, message FROM ${table} WHERE contact = ? AND sent_at IS NULL ORDER BY created_at`)
      .all(`chat:${sessionId}`) as unknown as Array<{ id: string; message: string }>;
    const mark = db.prepare(`UPDATE ${table} SET sent_at = ? WHERE id = ?`);
    for (const row of rows) {
      mark.run(now.toISOString(), row.id);
      messages.push(row.message);
    }
  }
  return messages;
}
