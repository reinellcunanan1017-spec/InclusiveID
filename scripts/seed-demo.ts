// Creates a demo clinic that is open every day. Safe to run more than once.
import { db } from "../src/data/database.js";
import { addService, setHours } from "../src/services/queue.js";

const id = "demo-clinic";

db.prepare(
  `INSERT OR IGNORE INTO identities (id, display_name, occupation, service_area, created_at, entity_type)
   VALUES (?, 'Demo Clinic', 'Medical clinic', 'Tarlac City', ?, 'business')`
).run(id, new Date().toISOString());

setHours(db, id, [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, opens: "00:00", closes: "23:59" })));

const existing = db.prepare("SELECT 1 FROM business_services WHERE identity_id = ?").get(id);
if (!existing) {
  addService(db, id, { name: "Check-up", durationMinutes: 15, priceCentavos: 50000 });
  addService(db, id, { name: "Follow-up", durationMinutes: 10, priceCentavos: 30000 });
}

console.log("Demo clinic is ready.");
