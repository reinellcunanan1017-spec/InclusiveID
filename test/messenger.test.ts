import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { QUEUE_SCHEMA } from "../src/data/queue-schema.ts";
import { BUSINESS_SCHEMA } from "../src/data/business-schema.ts";
import { addService, setHours } from "../src/services/queue.ts";
import { validSignature, handleMessages, sendPendingAlerts } from "../src/services/messenger.ts";

const now = new Date("2027-01-04T01:00:00Z");

test("only correctly signed calls are accepted", () => {
  const body = Buffer.from('{"object":"page"}');
  const good = "sha256=" + createHmac("sha256", "secret").update(body).digest("hex");
  assert.equal(validSignature(body, good, "secret"), true);
  assert.equal(validSignature(body, good, "other"), false);
  assert.equal(validSignature(body, undefined, "secret"), false);
});

test("a Messenger chat books a number, once, and gets the alert", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE identities (id TEXT PRIMARY KEY); INSERT INTO identities VALUES ('c');");
  db.exec(QUEUE_SCHEMA);
  db.exec(BUSINESS_SCHEMA);
  setHours(db, "c", [{ weekday: 1, opens: "08:00", closes: "17:00" }]);
  addService(db, "c", { name: "Check-up", durationMinutes: 15 });
  const sent: string[] = [];
  const send = async (_to: string, text: string) => { sent.push(text); };

  for (const [i, text] of ["1", "1", "Ana", "3"].entries()) {
    const body = { object: "page", entry: [{ messaging: [{ sender: { id: "99" }, message: { mid: `m${i}`, text } }] }] };
    await handleMessages(db, "c", body, send, now);
    await handleMessages(db, "c", body, send, now); // redelivery is ignored
  }
  assert.equal(sent.length, 4);
  assert.match(sent.at(-1) ?? "", /Queue number: 1/);
  await sendPendingAlerts(db, send, now);
  await sendPendingAlerts(db, send, now);
  assert.equal(sent.length, 5);
});
