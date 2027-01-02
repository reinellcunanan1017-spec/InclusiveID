// Local test chat. No login, so it is mounted in development only.
import { Router } from "express";
import { db } from "../data/database.js";
import { reply, takeAlerts, type Sessions } from "../services/menu-bot.js";

const router = Router();
const sessions: Sessions = new Map();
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
  res.json({ success: true, reply: reply(db, sessions, "all", sessionId, text) });
});

router.get("/alerts/:sessionId", (req, res) => {
  const sessionId = req.params.sessionId;
  res.json({ success: true, alerts: validSession(sessionId) ? takeAlerts(db, sessionId) : [] });
});

export default router;
