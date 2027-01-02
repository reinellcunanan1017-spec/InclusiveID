import express, { Router } from "express";
import { db } from "../data/database.js";
import { validSignature, handleMessages, sendPendingAlerts, pageSender } from "../services/messenger.js";

const router = Router();
const businessId = () => process.env.MESSENGER_BUSINESS_ID || "demo-clinic";

// Meta calls this once to confirm the webhook address.
router.get("/", (req, res) => {
  const expected = process.env.MESSENGER_VERIFY_TOKEN;
  if (expected && req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === expected) {
    res.type("text/plain").send(String(req.query["hub.challenge"] ?? ""));
    return;
  }
  res.sendStatus(403);
});

router.post("/", express.raw({ type: "application/json", limit: "100kb" }), (req, res) => {
  const appSecret = process.env.MESSENGER_APP_SECRET ?? "";
  const pageToken = process.env.MESSENGER_PAGE_TOKEN;
  if (!Buffer.isBuffer(req.body) || !validSignature(req.body, req.get("x-hub-signature-256"), appSecret) || !pageToken) {
    console.warn("Messenger call rejected: check MESSENGER_APP_SECRET and MESSENGER_PAGE_TOKEN.");
    res.sendStatus(403);
    return;
  }
  res.sendStatus(200); // answer Meta first, then reply to the customer
  let body: unknown;
  try {
    body = JSON.parse(req.body.toString("utf8"));
  } catch {
    return;
  }
  handleMessages(db, businessId(), body, pageSender(pageToken))
    .catch(error => console.error("Messenger handling error:", error));
});

export function startMessengerAlerts(): void {
  const pageToken = process.env.MESSENGER_PAGE_TOKEN;
  if (!pageToken) return;
  const send = pageSender(pageToken);
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await sendPendingAlerts(db, send);
    } catch (error) {
      console.error("Messenger alert worker error:", error);
    } finally {
      busy = false;
    }
  }, 3000);
}

export default router;
