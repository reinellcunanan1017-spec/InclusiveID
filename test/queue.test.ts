import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { QUEUE_SCHEMA } from "../src/data/queue-schema.ts";
import { migrateStatusConstraints } from "../src/data/status-migration.ts";
import * as q from "../src/services/queue.ts";

const monday9am = new Date("2027-01-04T01:00:00Z"); // 09:00 Philippine time

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON; CREATE TABLE identities (id TEXT PRIMARY KEY); INSERT INTO identities VALUES ('clinic');");
  db.exec(QUEUE_SCHEMA);
  q.setHours(db, "clinic", [{ weekday: 1, opens: "08:00", closes: "17:00" }]);
  const serviceId = q.addService(db, "clinic", { name: "Consultation", durationMinutes: 15 }).id;
  const book = (name: string, notifyAhead = 1) => q.issueTicket(db, "clinic",
    { serviceId, customerName: name, channel: "sms", contact: `+63900${name}`, notifyAhead }, monday9am);
  const alerts = () => (db.prepare("SELECT message FROM queue_notifications ORDER BY rowid").all() as Array<{ message: string }>).map(r => r.message);
  return { db, serviceId, book, alerts };
}

test("numbers, position and wait estimate", () => {
  const { db, book } = setup();
  book("A"); book("B");
  const c = book("C");
  assert.equal(c.number, 3);
  assert.deepEqual(q.ticketStatus(db, c.token, monday9am),
    { number: 3, status: "waiting", notifyAhead: 1, ahead: 2, estimatedMinutes: 30 });
});

test("a repeat booking returns the same number", () => {
  const { book } = setup();
  assert.equal(book("A").token, book("A").token);
});

test("alert fires once, at the chosen threshold", () => {
  const { db, book, alerts } = setup();
  book("A", 0); book("B", 0); book("C", 1);
  assert.equal(alerts().length, 1); // A is next straight away
  q.callNext(db, "clinic", monday9am); // serving A
  q.callNext(db, "clinic", monday9am); // serving B
  assert.equal(alerts().at(-1), "Queue number 3: 1 ahead of you.");
  const count = alerts().length;
  q.callNext(db, "clinic", monday9am);
  assert.equal(alerts().length, count);
});

test("absent customer moves back, then becomes a no-show", () => {
  const { db, book } = setup();
  book("A"); book("B"); book("C"); book("D");
  const called = () => q.callNext(db, "clinic", monday9am).serving;
  assert.equal(called(), 1);
  assert.equal(q.markAbsent(db, "clinic", monday9am).status, "moved_back");
  assert.deepEqual([called(), called(), called()], [2, 3, 1]);
  assert.equal(q.markAbsent(db, "clinic", monday9am).status, "no_show");
  assert.equal(called(), 4);
});

test("closed days are refused", () => {
  const { db, serviceId } = setup();
  assert.throws(() => q.issueTicket(db, "clinic",
    { serviceId, customerName: "A", channel: "walk_in" }, new Date("2027-01-03T01:00:00Z")), /closed/);
});

test("status migration keeps rows and allows review decisions", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE trust_evidence (id TEXT PRIMARY KEY, status TEXT CHECK (status IN ('pending', 'active', 'rejected', 'revoked')));
    CREATE TABLE identity_ownership (id TEXT PRIMARY KEY, status TEXT CHECK (status IN ('pending', 'active', 'revoked')));
    CREATE TABLE history (ownership_id TEXT REFERENCES identity_ownership(id));
    CREATE INDEX idx_status ON identity_ownership(status);
    INSERT INTO trust_evidence VALUES ('e', 'pending');
    INSERT INTO identity_ownership VALUES ('o', 'pending');
    INSERT INTO history VALUES ('o');
  `);
  migrateStatusConstraints(db);
  migrateStatusConstraints(db); // safe to run on every start
  db.exec("UPDATE trust_evidence SET status = 'approved'; UPDATE identity_ownership SET status = 'rejected';");
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'idx_status'").get());
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
});
