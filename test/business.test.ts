import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { QUEUE_SCHEMA } from "../src/data/queue-schema.ts";
import { BUSINESS_SCHEMA } from "../src/data/business-schema.ts";
import { addService, setHours } from "../src/services/queue.ts";
import * as biz from "../src/services/business.ts";
import * as book from "../src/services/bookings.ts";
import { reply, takeAlerts, type Sessions } from "../src/services/menu-bot.ts";

const now = new Date("2027-01-04T01:00:00Z"); // Monday 09:00 Philippine time

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE identities (id TEXT PRIMARY KEY, display_name TEXT, entity_type TEXT);
    CREATE TABLE user_accounts (id TEXT PRIMARY KEY, email TEXT, phone_e164 TEXT, status TEXT, email_verified_at TEXT, phone_verified_at TEXT);
    CREATE TABLE identity_ownership (identity_id TEXT, account_id TEXT, status TEXT);
    INSERT INTO identities VALUES ('law','Law Office','business'), ('fix','Plumber','business'), ('new','Unapproved','business');
    INSERT INTO user_accounts VALUES ('o','o@x.test',NULL,'active','t',NULL), ('s','s@x.test',NULL,'active','t',NULL), ('u','u@x.test',NULL,'active',NULL,NULL);
    INSERT INTO identity_ownership VALUES ('law','o','active'), ('fix','o','active'), ('new','u','pending');
  `);
  db.exec(QUEUE_SCHEMA);
  db.exec(BUSINESS_SCHEMA);
  const ids: Record<string, string> = {};
  for (const id of ["law", "fix", "new"]) {
    setHours(db, id, [{ weekday: 1, opens: "09:00", closes: "12:00" }]);
    ids[id] = addService(db, id, { name: "Service", durationMinutes: 60 }).id;
  }
  biz.setMode(db, "law", "appointment");
  biz.setMode(db, "fix", "job");
  return { db, ids };
}

test("roles: owner, verified staff, and nobody else", () => {
  const { db } = setup();
  assert.equal(biz.roleFor(db, "law", "o"), "owner");
  assert.equal(biz.roleFor(db, "law", "s"), null);
  biz.addStaff(db, "law", "s@x.test");
  assert.equal(biz.roleFor(db, "law", "s"), "staff");
  assert.equal(biz.roleFor(db, "fix", "s"), null);
  assert.throws(() => biz.addStaff(db, "law", "u@x.test"), /verified/);
  db.exec("UPDATE identity_ownership SET status = 'revoked' WHERE identity_id = 'law'");
  assert.equal(biz.roleFor(db, "law", "s"), null);
});

test("only approved businesses are listed", () => {
  const { db } = setup();
  assert.deepEqual(biz.directory(db).map(b => b.id), ["law", "fix"]);
});

test("a taken slot cannot be booked twice", () => {
  const { db, ids } = setup();
  assert.deepEqual(book.freeSlots(db, "law", ids.law!, "2027-01-04", now), ["10:00", "11:00"]);
  const input = { serviceId: ids.law!, customerName: "A", contact: "c", channel: "web", date: "2027-01-04", time: "10:00" };
  book.createBooking(db, "law", input, now);
  assert.throws(() => book.createBooking(db, "law", input, now), /no longer/);
  assert.deepEqual(book.freeSlots(db, "law", ids.law!, "2027-01-04", now), ["11:00"]);
});

test("chat: choose a law office, book, and get the confirmation", () => {
  const { db } = setup();
  const sessions: Sessions = new Map();
  const say = (t: string) => reply(db, sessions, "all", "ana", t, now);
  assert.match(say("hi"), /1\. Law Office/);
  assert.match(say("1"), /appointment/);
  say("1"); say("1");
  assert.match(say("1"), /Anong oras/);
  say("1");
  assert.match(say("Ana"), /2027-01-04 10:00/);
  const id = (book.listBookings(db, "law")[0] as { id: string }).id;
  book.decideBooking(db, "law", id, "confirm");
  assert.match(takeAlerts(db, "ana")[0] ?? "", /Kumpirmado/);
  assert.match(say("2"), /kumpirmado/);
});

test("chat: a job request needs a quote or schedule to confirm", () => {
  const { db } = setup();
  const sessions: Sessions = new Map();
  const say = (t: string) => reply(db, sessions, "fix", "ben", t, now);
  say("1"); say("1"); say("Tumutulo ang gripo, Brgy. San Roque");
  assert.match(say("Ben"), /Natanggap/);
  const id = (book.listBookings(db, "fix")[0] as { id: string }).id;
  assert.throws(() => book.decideBooking(db, "fix", id, "confirm"), /agreed/);
  assert.equal(book.decideBooking(db, "fix", id, "confirm", "Bukas 2PM, PHP 500").status, "confirmed");
});
