import { Router, type Request, type Response, type NextFunction } from "express";
import { rateLimit } from "express-rate-limit";
import { db } from "../data/database.js";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  QueueError, addService, setHours, issueTicket, callNext, markAbsent,
  ticketStatus, setNotifyAhead, cancelTicket, todayQueue
} from "../services/queue.js";
import { roleFor } from "../services/business.js";

const router = Router();
const publicLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false });

function handle(work: (req: Request, res: Response) => unknown) {
  return (req: Request, res: Response) => {
    try {
      res.json({ success: true, data: work(req, res) ?? null });
    } catch (error) {
      if (error instanceof QueueError) {
        res.status(error.status).json({ success: false, error: error.message });
        return;
      }
      console.error("Queue error:", error);
      res.status(500).json({ success: false, error: "The queue request could not be completed." });
    }
  };
}

// The owner or staff can run the queue; only the owner changes hours and services.
function allow(ownerOnly: boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = roleFor(db, String(req.params.businessId), res.locals.accountId as string);
    if (!role || (ownerOnly && role !== "owner")) {
      res.status(403).json({ success: false, error: ownerOnly ? "Only the owner can do this." : "You do not work for this business." });
      return;
    }
    next();
  };
}

const owner = [authenticate, allow(true)];
const member = [authenticate, allow(false)];
const businessId = (req: Request) => String(req.params.businessId);
const token = (req: Request) => String(req.params.token);
const text = (value: unknown) => (typeof value === "string" ? value : "");

// Owner / staff
router.get("/businesses/:businessId/today", member, handle(req => todayQueue(db, businessId(req))));

router.put("/businesses/:businessId/hours", owner, handle(req =>
  setHours(db, businessId(req), Array.isArray(req.body?.days) ? req.body.days : [])));

router.post("/businesses/:businessId/services", owner, handle(req =>
  addService(db, businessId(req), {
    name: text(req.body?.name),
    durationMinutes: req.body?.durationMinutes,
    priceCentavos: req.body?.priceCentavos
  })));

router.post("/businesses/:businessId/tickets", member, handle(req =>
  issueTicket(db, businessId(req), {
    serviceId: text(req.body?.serviceId),
    customerName: text(req.body?.customerName),
    channel: req.body?.channel ?? "walk_in",
    contact: text(req.body?.contact),
    notifyAhead: req.body?.notifyAhead
  })));

router.post("/businesses/:businessId/next", member, handle(req => callNext(db, businessId(req))));
router.post("/businesses/:businessId/absent", member, handle(req => markAbsent(db, businessId(req))));

// Customer, using the secret token in their queue link
router.get("/tickets/:token", publicLimiter, handle(req => ticketStatus(db, token(req))));
router.patch("/tickets/:token", publicLimiter, handle(req => setNotifyAhead(db, token(req), req.body?.notifyAhead)));
router.post("/tickets/:token/cancel", publicLimiter, handle(req => cancelTicket(db, token(req))));

export default router;
