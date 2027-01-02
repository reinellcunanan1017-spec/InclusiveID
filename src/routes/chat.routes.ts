// Local test chat for the demo clinic. No login, so it is mounted in development only.
import { Router } from "express";
import { db } from "../data/database.js";
import { reply, takeAlerts, type Sessions } from "../services/menu-bot.js";
import { QueueError, callNext, markAbsent } from "../services/queue.js";

const router = Router();
const sessions: Sessions = new Map();
const DEMO_ID = "demo-clinic";
const validSession = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9-]{8,64}$/i.test(value);

// Never expose the test chat through a public tunnel.
router.use((req, res, next) => {
  if (req.get("cf-connecting-ip") || req.get("x-forwarded-for")) {
    res.sendStatus(404);
    return;
  }
  next();
});

router.post("/message", (req, res) => {
  const { sessionId, text } = req.body ?? {};
  if (!validSession(sessionId) || typeof text !== "string" || text.length > 200) {
    res.status(400).json({ success: false, error: "Invalid message." });
    return;
  }
  res.json({ success: true, reply: reply(db, sessions, DEMO_ID, sessionId, text) });
});

router.get("/alerts/:sessionId", (req, res) => {
  const sessionId = req.params.sessionId;
  res.json({ success: true, alerts: validSession(sessionId) ? takeAlerts(db, sessionId) : [] });
});

// Stand-in for the secretary's buttons while there is no staff screen.
router.post("/staff/:action", (req, res) => {
  try {
    if (req.params.action === "next") {
      const { serving } = callNext(db, DEMO_ID);
      res.json({ success: true, message: serving === null ? "No one is waiting." : `Now serving number ${serving}.` });
    } else if (req.params.action === "absent") {
      const result = markAbsent(db, DEMO_ID);
      res.json({ success: true, message: `Number ${result.number}: ${result.status.replace("_", " ")}.` });
    } else {
      res.status(404).json({ success: false, message: "Unknown action." });
    }
  } catch (error) {
    if (!(error instanceof QueueError)) console.error("Demo staff error:", error);
    res.status(error instanceof QueueError ? error.status : 500)
      .json({ success: false, message: error instanceof QueueError ? error.message : "Request failed." });
  }
});

export default router;
