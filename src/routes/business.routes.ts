import { Router, type Request, type Response, type NextFunction } from "express";
import { db } from "../data/database.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { BusinessError, myBusinesses, roleFor, setMode, listStaff, addStaff, removeStaff } from "../services/business.js";
import { listBookings, decideBooking } from "../services/bookings.js";

const router = Router();
const id = (req: Request) => String(req.params.businessId);
const text = (value: unknown) => (typeof value === "string" ? value : "");

function handle(work: (req: Request, res: Response) => unknown) {
  return (req: Request, res: Response) => {
    try {
      res.json({ success: true, data: work(req, res) ?? null });
    } catch (error) {
      if (error instanceof BusinessError) {
        res.status(error.status).json({ success: false, error: error.message });
        return;
      }
      console.error("Business error:", error);
      res.status(500).json({ success: false, error: "The request could not be completed." });
    }
  };
}

function allow(ownerOnly: boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = roleFor(db, id(req), res.locals.accountId as string);
    if (!role || (ownerOnly && role !== "owner")) {
      res.status(403).json({ success: false, error: ownerOnly ? "Only the owner can do this." : "You do not work for this business." });
      return;
    }
    next();
  };
}

const member = [authenticate, allow(false)];
const owner = [authenticate, allow(true)];

router.get("/mine", authenticate, handle((_req, res) => myBusinesses(db, res.locals.accountId as string)));
router.get("/:businessId/bookings", member, handle(req => listBookings(db, id(req))));
router.post("/:businessId/bookings/:bookingId/:action", member, handle(req =>
  decideBooking(db, id(req), String(req.params.bookingId), String(req.params.action), text(req.body?.note))));

router.put("/:businessId/mode", owner, handle(req => setMode(db, id(req), text(req.body?.mode))));
router.get("/:businessId/staff", owner, handle(req => listStaff(db, id(req))));
router.post("/:businessId/staff", owner, handle(req => addStaff(db, id(req), text(req.body?.identifier))));
router.delete("/:businessId/staff/:accountId", owner, handle(req => removeStaff(db, id(req), String(req.params.accountId))));

export default router;
