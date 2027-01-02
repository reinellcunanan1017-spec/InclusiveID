// Facebook Messenger adapter: verifies Meta's calls, passes text to the menu bot,
// and sends replies and queued alerts.
import type { DatabaseSync } from "node:sqlite";
import { createHmac, timingSafeEqual } from "node:crypto";
import { reply, type Sessions } from "./menu-bot.js";

export type Send = (recipientId: string, text: string) => Promise<void>;

export function validSignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  const supplied = Buffer.from(header.slice(7), "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function incomingMessages(body: any): Array<{ id: string; senderId: string; text: string }> {
  if (body?.object !== "page" || !Array.isArray(body.entry)) return [];
  const found: Array<{ id: string; senderId: string; text: string }> = [];
  for (const entry of body.entry) {
    for (const event of entry?.messaging ?? []) {
      const senderId = event?.sender?.id;
      const text = event?.message?.text ?? (event?.postback ? "hi" : undefined);
      if (typeof senderId !== "string" || typeof text !== "string" || event.message?.is_echo) continue;
      const id = event.message?.mid ?? `${senderId}:${event.timestamp}`;
      found.push({ id, senderId, text: text.slice(0, 200) });
    }
  }
  return found;
}

const seen = new Set<string>();
const sessions: Sessions = new Map();

export async function handleMessages(db: DatabaseSync, businessId: string, body: unknown, send: Send, now = new Date()) {
  for (const message of incomingMessages(body)) {
    console.info("Messenger message received.");
    // Meta may deliver the same message again.
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    if (seen.size > 5000) seen.delete(seen.values().next().value as string);

    const answer = reply(db, sessions, businessId, `messenger:${message.senderId}`, message.text, now,
      { channel: "messenger", contact: message.senderId });
    try {
      await send(message.senderId, answer);
    } catch (error) {
      console.error("Messenger reply failed:", error);
    }
  }
}

export async function sendPendingAlerts(db: DatabaseSync, send: Send, now = new Date()) {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'booking_notifications'").get();
  for (const table of exists ? ["queue_notifications", "booking_notifications"] : ["queue_notifications"]) {
    const rows = db.prepare(
      `SELECT id, contact, message FROM ${table} WHERE channel = 'messenger' AND sent_at IS NULL ORDER BY created_at LIMIT 20`
    ).all() as unknown as Array<{ id: string; contact: string; message: string }>;
    for (const row of rows) {
      // Marked before sending so a failing alert is logged once and never repeats.
      db.prepare(`UPDATE ${table} SET sent_at = ? WHERE id = ?`).run(now.toISOString(), row.id);
      try {
        await send(row.contact, row.message);
      } catch (error) {
        console.error("Messenger alert failed:", error);
      }
    }
  }
}

export function pageSender(pageToken: string): Send {
  return async (recipientId, text) => {
    const response = await fetch("https://graph.facebook.com/me/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${pageToken}` },
      body: JSON.stringify({ recipient: { id: recipientId }, messaging_type: "UPDATE", message: { text } }),
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) throw new Error(`Messenger API ${response.status}: ${await response.text()}`);
  };
}
