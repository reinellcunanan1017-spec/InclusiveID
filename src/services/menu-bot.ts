// Menu-style chat bot. Channels (web now, Messenger/Viber later) pass in text
// and show the reply; all booking rules stay in queue.ts.
import type { DatabaseSync } from "node:sqlite";
import { QueueError, issueTicket, ticketStatus, cancelTicket } from "./queue.js";

type Session = {
  step: "menu" | "service" | "name" | "notify";
  serviceId?: string;
  name?: string;
  token?: string;
};

export type Sessions = Map<string, Session>;

type Service = { id: string; name: string; price_centavos: number | null };

const MENU = [
  "Kumusta! Ano po ang kailangan ninyo?",
  "1. Kumuha ng queue number",
  "2. Tingnan ang aking pila",
  "3. I-cancel ang aking number",
  "(Reply 0 anytime to return here.)"
].join("\n");

function services(db: DatabaseSync, businessId: string): Service[] {
  return db.prepare(
    "SELECT id, name, price_centavos FROM business_services WHERE identity_id = ? ORDER BY created_at, name"
  ).all(businessId) as unknown as Service[];
}

function serviceMenu(list: Service[]): string {
  const lines = list.map((s, i) =>
    `${i + 1}. ${s.name}${s.price_centavos === null ? "" : ` (PHP ${(s.price_centavos / 100).toFixed(2)})`}`);
  return ["Anong serbisyo po?", ...lines].join("\n");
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
  const text = input.trim();
  const session = sessions.get(sessionId) ?? { step: "menu" as const };
  sessions.set(sessionId, session);

  if (["0", "menu", "hi", "hello"].includes(text.toLowerCase()) && !(text === "0" && session.step === "notify")) {
    session.step = "menu";
    return MENU;
  }

  try {
    if (session.step === "menu") {
      if (text === "1") {
        const list = services(db, businessId);
        if (list.length === 0) return "Wala pang serbisyo ang negosyong ito.";
        session.step = "service";
        return serviceMenu(list);
      }
      if (text === "2" || text === "3") {
        if (!session.token) return "Wala pa po kayong queue number sa chat na ito. Reply 1 para kumuha.";
        if (text === "3") {
          cancelTicket(db, session.token, now);
          delete session.token;
          return "Na-cancel na po ang inyong number.";
        }
        const status = ticketStatus(db, session.token, now);
        if (status.status === "waiting") {
          return `Number ${status.number}: ${status.ahead} pa ang nauuna, mga ${status.estimatedMinutes} minuto.`;
        }
        const label: Record<string, string> = {
          serving: "kayo na po ang tinatawag", done: "tapos na", cancelled: "na-cancel",
          no_show: "hindi po kayo dumating", expired: "lumipas na ang araw"
        };
        return `Number ${status.number}: ${label[status.status] ?? status.status}.`;
      }
      return MENU;
    }

    if (session.step === "service") {
      const list = services(db, businessId);
      const chosen = /^\d+$/.test(text) ? list[Number(text) - 1] : undefined;
      if (!chosen) return serviceMenu(list);
      session.serviceId = chosen.id;
      session.step = "name";
      return "Ano po ang pangalan ng pasyente o customer?";
    }

    if (session.step === "name") {
      if (!text || text.length > 100) return "Pakilagay po ang pangalan.";
      session.name = text;
      session.step = "notify";
      return "Ilang tao bago kayo gusto ninyong maabisuhan? (hal. 3 o 5)";
    }

    if (!/^\d+$/.test(text) || Number(text) > 50) return "Numero po mula 0 hanggang 50.";
    const ticket = issueTicket(db, businessId, {
      serviceId: session.serviceId ?? "",
      customerName: session.name ?? "",
      channel: who.channel,
      contact: who.contact,
      notifyAhead: Number(text)
    }, now);
    session.token = ticket.token;
    session.step = "menu";
    const status = ticketStatus(db, ticket.token, now);
    return `${ticket.existing ? "May number na po kayo" : "Ayos na po"}! Queue number: ${ticket.number}. ` +
      `${status.ahead} ang nauuna, mga ${status.estimatedMinutes} minuto.\nReply 2 para tingnan ang pila.`;
  } catch (error) {
    session.step = "menu";
    if (error instanceof QueueError) return `Paumanhin: ${error.message}`;
    throw error;
  }
}

// Returns unsent alerts for this chat and marks them sent.
export function takeAlerts(db: DatabaseSync, sessionId: string, now = new Date()): string[] {
  const rows = db.prepare(
    "SELECT id, message FROM queue_notifications WHERE contact = ? AND sent_at IS NULL ORDER BY created_at"
  ).all(`chat:${sessionId}`) as unknown as Array<{ id: string; message: string }>;
  const mark = db.prepare("UPDATE queue_notifications SET sent_at = ? WHERE id = ?");
  for (const row of rows) mark.run(now.toISOString(), row.id);
  return rows.map(row => row.message);
}
