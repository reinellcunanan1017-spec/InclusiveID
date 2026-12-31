
import type { Request, Response, NextFunction } from "express";
import { createHash } from "node:crypto";
import { db } from "../data/database.js";

export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  try {
    const authorization = req.get("authorization");

    if (!authorization || !authorization.startsWith("Bearer ")) {
      res.status(401).json({
        success: false,
        error: "Authentication required."
      });
      return;
    }

    const token = authorization.slice(7).trim();

    if (!/^[a-f0-9]{64}$/i.test(token)) {
      res.status(401).json({
        success: false,
        error: "Invalid session token."
      });
      return;
    }

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const now = new Date().toISOString();

    const session = db.prepare(`
      SELECT s.account_id
      FROM user_sessions s
      JOIN user_accounts a
        ON a.id = s.account_id
      WHERE s.token_hash = ?
        AND s.revoked_at IS NULL
        AND s.expires_at > ?
        AND a.status = 'active'
    `).get(tokenHash, now) as {
      account_id: string;
    } | undefined;

    if (!session) {
      res.status(401).json({
        success: false,
        error: "Session is invalid, expired, or revoked."
      });
      return;
    }

    res.locals.accountId = session.account_id;
    next();

  } catch (error) {
    console.error("Authentication error:", error);

    res.status(500).json({
      success: false,
      error: "Authentication could not be completed."
    });
  }
}

export function optionalAuthenticate(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authorization = req.get("authorization");

  if (!authorization) {
    next();
    return;
  }

  authenticate(req, res, next);
}
