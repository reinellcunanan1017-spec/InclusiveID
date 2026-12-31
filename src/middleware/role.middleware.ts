import type {
  Request,
  Response,
  NextFunction
} from "express";

import { db } from "../data/database.js";

export function requireReviewer(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  try {
    const accountId = res.locals.accountId;

    if (typeof accountId !== "string") {
      res.status(401).json({
        success: false,
        error: "Authentication required."
      });
      return;
    }

    const role = db.prepare(`
      SELECT role
      FROM account_roles
      WHERE account_id = ?
        AND role IN ('reviewer', 'admin')
      LIMIT 1
    `).get(accountId);

    if (!role) {
      res.status(403).json({
        success: false,
        error: "Reviewer authorization required."
      });
      return;
    }

    next();
  } catch (error) {
    console.error("Role authorization error:", error);

    res.status(500).json({
      success: false,
      error: "Authorization could not be completed."
    });
  }
}