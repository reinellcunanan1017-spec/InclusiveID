
import { requireReviewer } from "../middleware/role.middleware.js";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { db } from "../data/database.js";
import { authenticate } from "../middleware/auth.middleware.js";

const router = Router();

// SUBMIT AN OWNERSHIP CLAIM
router.post("/claim", authenticate, (req, res) => {
  const accountId = res.locals.accountId;
  const { identityId } = req.body ?? {};

  if (
    typeof accountId !== "string" ||
    typeof identityId !== "string" ||
    !identityId.trim()
  ) {
    return res.status(400).json({
      success: false,
      error: "A valid identity ID is required."
    });
  }

  try {
    // Confirm that the identity exists.
    const identity = db.prepare(`
      SELECT id
      FROM identities
      WHERE id = ?
    `).get(identityId.trim());

    if (!identity) {
      return res.status(404).json({
        success: false,
        error: "Identity not found."
      });
    }

    const ownership = {
      id: randomUUID(),
      accountId,
      identityId: identityId.trim(),
      status: "pending",
      claimMethod: "manual_review",
      createdAt: new Date().toISOString()
    };

    db.prepare(`
      INSERT INTO identity_ownership (
        id,
        account_id,
        identity_id,
        status,
        claim_method,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      ownership.id,
      ownership.accountId,
      ownership.identityId,
      ownership.status,
      ownership.claimMethod,
      ownership.createdAt
    );

    return res.status(201).json({
      success: true,
      message: "Ownership claim submitted for review.",
      data: ownership
    });

  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    if (message.includes("UNIQUE constraint failed")) {
      return res.status(409).json({
        success: false,
        error: "This identity already has a pending or active ownership claim."
      });
    }

    console.error("Ownership claim error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to submit ownership claim."
    });
  }
});

// VIEW YOUR OWN OWNERSHIP CLAIMS
router.get("/mine", authenticate, (req, res) => {
  const accountId = res.locals.accountId;

  try {
    const claims = db.prepare(`
      SELECT
        o.id,
        o.id AS ownership_id,
        o.identity_id,
        o.status,
        o.status AS ownership_status,
        o.claim_method,
        o.created_at,
        o.created_at AS ownership_created_at,
        o.verified_at,
        i.display_name,
        i.entity_type,
        i.verification_status,
        i.visibility,
        i.occupation,
        i.service_area,
        b.business_name,
        b.business_activity,
        b.business_type,
        b.business_size,
        b.business_location,
        b.registration_language
      FROM identity_ownership o
      JOIN identities i
        ON i.id = o.identity_id
      LEFT JOIN business_profiles b
        ON b.identity_id = i.id
      WHERE o.account_id = ?
      ORDER BY o.created_at DESC
    `).all(accountId);

    return res.json({
      success: true,
      count: claims.length,
      data: claims
    });

  } catch (error) {
    console.error("Ownership retrieval error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to retrieve ownership claims."
    });
  }
});

// REVIEWER QUEUE - PENDING OWNERSHIP CLAIMS
router.get("/review-queue", authenticate, requireReviewer, (req, res) => {
  const reviewerId = res.locals.accountId;

  if (typeof reviewerId !== "string") {
    return res.status(401).json({
      success: false,
      error: "Authentication required."
    });
  }

  try {
    const claims = db.prepare(`
      SELECT
        o.id AS ownership_id,
        o.identity_id,
        o.status,
        o.claim_method,
        o.created_at,
        i.display_name,
        i.entity_type,
        i.verification_status,
        i.visibility,
        i.occupation,
        i.service_area,
        b.business_name,
        b.business_activity,
        b.business_type,
        b.business_size,
        b.business_location,
        b.registration_language
      FROM identity_ownership o
      JOIN identities i
        ON i.id = o.identity_id
      LEFT JOIN business_profiles b
        ON b.identity_id = i.id
      WHERE o.status = 'pending'
        AND o.account_id <> ?
      ORDER BY o.created_at ASC
    `).all(reviewerId);

    return res.json({
      success: true,
      count: claims.length,
      data: claims
    });

  } catch (error) {
    console.error("Ownership review queue error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to retrieve ownership review queue."
    });
  }
});
// VIEW THE HISTORY OF YOUR OWN OWNERSHIP CLAIM
router.get("/:id/history", authenticate, (req, res) => {
  const accountId = res.locals.accountId;
  const ownershipId = req.params.id;

  if (
    typeof accountId !== "string" ||
    typeof ownershipId !== "string" ||
    !ownershipId.trim()
  ) {
    return res.status(400).json({
      success: false,
      error: "A valid ownership ID is required."
    });
  }

  try {
    // Confirm that this claim belongs to the authenticated account.
    const claim = db.prepare(`
      SELECT
        id,
        identity_id,
        status,
        claim_method,
        created_at,
        verified_at
      FROM identity_ownership
      WHERE id = ?
        AND account_id = ?
    `).get(ownershipId.trim(), accountId);

    // Do not reveal whether another account's claim exists.
    if (!claim) {
      return res.status(404).json({
        success: false,
        error: "Ownership claim not found."
      });
    }

    const history = db.prepare(`
      SELECT
        action,
        reason,
        timestamp
      FROM ownership_audit_records
      WHERE ownership_id = ?
      ORDER BY timestamp ASC, id ASC
    `).all(ownershipId.trim());

    return res.json({
      success: true,
      data: {
        claim,
        history
      }
    });

  } catch (error) {
    console.error("Ownership history error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to retrieve ownership history."
    });
  }
});


// REVIEW AN OWNERSHIP CLAIM
router.post(
  "/:id/review",
  authenticate,
  requireReviewer,
  (req, res) => {
    const reviewerId = res.locals.accountId;
    const ownershipId = req.params.id;
    const { decision, reason } = req.body ?? {};

    if (
      typeof reviewerId !== "string" ||
      typeof ownershipId !== "string" ||
      !["approve", "reject"].includes(decision) ||
      typeof reason !== "string" ||
      !reason.trim() ||
      reason.trim().length > 1000
    ) {
      return res.status(400).json({
        success: false,
        error: "A valid decision and reason are required."
      });
    }

    try {
      db.exec("BEGIN IMMEDIATE");

      const claim = db.prepare(`
        SELECT account_id, status
        FROM identity_ownership
        WHERE id = ?
      `).get(ownershipId) as {
        account_id: string;
        status: string;
      } | undefined;

      if (!claim) {
        db.exec("ROLLBACK");
        return res.status(404).json({
          success: false,
          error: "Ownership claim not found."
        });
      }

      if (claim.account_id === reviewerId) {
        db.exec("ROLLBACK");
        return res.status(403).json({
          success: false,
          error: "You cannot review your own claim."
        });
      }

      if (claim.status !== "pending") {
        db.exec("ROLLBACK");
        return res.status(409).json({
          success: false,
          error: "Only pending claims can be reviewed."
        });
      }

      const now = new Date().toISOString();
      const approved = decision === "approve";
      const newStatus = approved ? "active" : "rejected";

      db.prepare(`
        UPDATE identity_ownership
        SET status = ?,
            verified_at = ?
        WHERE id = ?
      `).run(
        newStatus,
        approved ? now : null,
        ownershipId
      );

      db.prepare(`
        INSERT INTO ownership_audit_records (
          id,
          ownership_id,
          action,
          actor_account_id,
          reason,
          timestamp
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        randomUUID(),
        ownershipId,
        approved
          ? "ownership_approved"
          : "ownership_rejected",
        reviewerId,
        reason.trim(),
        now
      );

      db.exec("COMMIT");

      return res.json({
        success: true,
        message: `Ownership claim ${decision}d.`,
        data: {
          ownershipId,
          status: newStatus,
          reviewedAt: now
        }
      });

    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Transaction may not have started.
      }

      console.error("Ownership review error:", error);

      return res.status(500).json({
        success: false,
        error: "Unable to review ownership claim."
      });
    }
  }
);
// REVOKE AN ACTIVE OWNERSHIP CLAIM
router.post(
  "/:id/revoke",
  authenticate,
  requireReviewer,
  (req, res) => {
    const reviewerId = res.locals.accountId;
    const ownershipId = req.params.id;
    const { reason } = req.body ?? {};

    if (
      typeof reviewerId !== "string" ||
      typeof ownershipId !== "string" ||
      typeof reason !== "string" ||
      !reason.trim() ||
      reason.trim().length > 1000
    ) {
      return res.status(400).json({
        success: false,
        error: "A valid revocation reason is required."
      });
    }

    try {
      db.exec("BEGIN IMMEDIATE");

      const claim = db.prepare(`
        SELECT account_id, status
        FROM identity_ownership
        WHERE id = ?
      `).get(ownershipId) as {
        account_id: string;
        status: string;
      } | undefined;

      if (!claim) {
        db.exec("ROLLBACK");

        return res.status(404).json({
          success: false,
          error: "Ownership claim not found."
        });
      }

      if (claim.account_id === reviewerId) {
        db.exec("ROLLBACK");

        return res.status(403).json({
          success: false,
          error: "You cannot revoke your own ownership claim."
        });
      }

      if (claim.status !== "active") {
        db.exec("ROLLBACK");

        return res.status(409).json({
          success: false,
          error: "Only active ownership claims can be revoked."
        });
      }

      const now = new Date().toISOString();

      db.prepare(`
        UPDATE identity_ownership
        SET status = ?
        WHERE id = ?
      `).run("revoked", ownershipId);

      db.prepare(`
        INSERT INTO ownership_audit_records (
          id,
          ownership_id,
          action,
          actor_account_id,
          reason,
          timestamp
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        randomUUID(),
        ownershipId,
        "ownership_revoked",
        reviewerId,
        reason.trim(),
        now
      );

      db.exec("COMMIT");

      return res.json({
        success: true,
        message: "Ownership claim revoked successfully.",
        data: {
          ownershipId,
          status: "revoked",
          revokedAt: now
        }
      });

    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Transaction may not have started.
      }

      console.error("Ownership revocation error:", error);

      return res.status(500).json({
        success: false,
        error: "Unable to revoke ownership claim."
      });
    }
  }
);
export default router;

