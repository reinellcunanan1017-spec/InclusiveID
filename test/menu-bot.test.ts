import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { QUEUE_SCHEMA } from "../src/data/queue-schema.ts";
import { BUSINESS_SCHEMA } from "../src/data/business-schema.ts";
import { addService, setHours, callNext, issueTicket, todayQueue } from "../src/services/queue.ts";
import { reply, takeAlerts, type Sessions } from "../src/services/menu-bot.ts";

const now = new Date("2027-01-04T01:00:00Z"); // Monday 09:00 Philippine time

test("book, check, get alerted and cancel through the chat", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE identities (id TEXT PRIMARY KEY); INSERT INTO identities VALUES ('c');");
  db.exec(QUEUE_SCHEMA);
  db.exec(BUSINESS_SCHEMA);
  setHours(db, "c", [{ weekday: 1, opens: "08:00", closes: "17:00" }]);
  addService(db, "c", { name: "Check-up", durationMinutes: 15 });
  const sessions: Sessions = new Map();
  const say = (who: string, text: string) => reply(db, sessions, "c", who, text, now);
  const book = (who: string, notify: string) => ["1", "1", who, notify].map(t => say(who, t)).at(-1) ?? "";

  assert.match(book("ana", "3"), /Queue number: 1/);
  assert.match(book("ben", "0"), /Queue number: 2/);
  assert.match(say("ben", "2"), /1 pa ang nauuna, mga 15 minuto/);
  assert.equal(takeAlerts(db, "ben").length, 0);
  callNext(db, "c", now);
  callNext(db, "c", now);
  assert.match(say("ben", "2"), /tinatawag/);
  assert.equal(takeAlerts(db, "ana").length, 1);
  assert.equal(takeAlerts(db, "ana").length, 0);

  assert.match(book("cara", "0"), /Queue number: 3/);
  assert.match(say("cara", "3"), /Na-cancel/);
  assert.match(say("cara", "2"), /Wala pa/);
});

test("staff view lists today's tickets with the one being served first", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE identities (id TEXT PRIMARY KEY); INSERT INTO identities VALUES ('c');");
  db.exec(QUEUE_SCHEMA);
  db.exec(BUSINESS_SCHEMA);
  setHours(db, "c", [{ weekday: 1, opens: "08:00", closes: "17:00" }]);
  const serviceId = addService(db, "c", { name: "Check-up", durationMinutes: 15 }).id;
  for (const customerName of ["A", "B"]) issueTicket(db, "c", { serviceId, customerName, channel: "walk_in" }, now);
  callNext(db, "c", now);
  const view = todayQueue(db, "c", now);
  assert.deepEqual(view.tickets.map(t => t.status), ["serving", "waiting"]);
  assert.equal(view.services.length, 1);
});
