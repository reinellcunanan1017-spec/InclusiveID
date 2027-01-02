// Demo businesses, one or more for each booking mode. Safe to run more than once.
import { db } from "../src/data/database.js";
import { addService, setHours } from "../src/services/queue.js";
import { setMode, type Mode } from "../src/services/business.js";

const demos: Array<{ id: string; name: string; mode: Mode; services: Array<[string, number, number?]> }> = [
  { id: "demo-clinic", name: "Demo Clinic", mode: "queue", services: [["Check-up", 15, 50000], ["Follow-up", 10, 30000]] },
  { id: "demo-dental", name: "Demo Dental", mode: "appointment", services: [["Cleaning", 45, 80000], ["Tooth extraction", 60, 100000]] },
  { id: "demo-law", name: "Demo Law Office", mode: "appointment", services: [["Consultation", 60, 150000], ["Notary", 30]] },
  { id: "demo-mechanic", name: "Demo Auto Repair", mode: "job", services: [["Home service check", 60], ["Change oil", 45]] },
  { id: "demo-plumber", name: "Demo Plumber", mode: "job", services: [["Leak repair", 60], ["Installation", 120]] }
];

for (const demo of demos) {
  db.prepare(
    `INSERT OR IGNORE INTO identities (id, display_name, occupation, service_area, created_at, entity_type)
     VALUES (?, ?, ?, 'Tarlac City', ?, 'business')`
  ).run(demo.id, demo.name, demo.name, new Date().toISOString());
  setMode(db, demo.id, demo.mode);
  setHours(db, demo.id, [0, 1, 2, 3, 4, 5, 6].map(weekday => ({
    weekday, opens: demo.mode === "queue" ? "00:00" : "08:00", closes: demo.mode === "queue" ? "23:59" : "17:00"
  })));
  if (!db.prepare("SELECT 1 FROM business_services WHERE identity_id = ?").get(demo.id)) {
    for (const [name, durationMinutes, priceCentavos] of demo.services) {
      addService(db, demo.id, { name, durationMinutes, priceCentavos: priceCentavos ?? null });
    }
  }
}

console.log(`${demos.length} demo businesses are ready.`);
