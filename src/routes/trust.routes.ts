import { Router } from "express";
import { randomUUID } from "node:crypto";
import { db } from "../data/database.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { requireReviewer } from "../middleware/role.middleware.js";

const router = Router();

type EvidenceRow = {
  id: string;
  identity_id: string;
  skill: string;
  evidence_description: string;
  evidence_reference: string | null;
  status: "pending" | "approved" | "rejected";
  submitted_at: string;
  reviewed_at: string | null;
  verifier_id: string | null;
  decision_reason: string | null;
};

function hasActiveOwnership(
  accountId: string,
  identityId: string
): boolean {
  const ownership = db.prepare(`
    SELECT id
    FROM identity_ownership
    WHERE account_id = ?
      AND identity_id = ?
      AND status = 'active'
    LIMIT 1
  `).get(accountId, identityId);

  return Boolean(ownership);
}

function isReviewer(accountId: string): boolean {
  const role = db.prepare(`
    SELECT role
    FROM account_roles
    WHERE account_id = ?
      AND role IN ('reviewer', 'admin')
    LIMIT 1
  `).get(accountId);

  return Boolean(role);
}

function formatEvidence(row: EvidenceRow) {
  return {
    id: row.id,
    identityId: row.identity_id,
    skill: row.skill,
    evidenceDescription: row.evidence_description,
    ...(row.evidence_reference !== null
      ? { evidenceReference: row.evidence_reference }
      : {}),
    status: row.status,
    submittedAt: row.submitted_at,
    ...(row.reviewed_at !== null
      ? { reviewedAt: row.reviewed_at }
      : {}),
    ...(row.verifier_id !== null
      ? { verifierId: row.verifier_id }
      : {}),
    ...(row.decision_reason !== null
      ? { decisionReason: row.decision_reason }
      : {})
  };
}

function canAccessEvidence(
  accountId: string,
  identityId: string
): boolean {
  return (
    hasActiveOwnership(accountId, identityId) ||
    isReviewer(accountId)
  );
}

// SUBMIT EVIDENCE
router.post("/submit", authenticate, (req, res) => {
  const accountId = res.locals.accountId as string;

  const {
    identityId,
    skill,
    evidenceDescription,
    evidenceReference
  } = req.body ?? {};

  if (
    typeof identityId !== "string" ||
    typeof skill !== "string" ||
    typeof evidenceDescription !== "string" ||
    !identityId.trim() ||
    !skill.trim() ||
    !evidenceDescription.trim()
  ) {
    return res.status(400).json({
      success: false,
      error: "identityId, skill, and evidenceDescription are required."
    });
  }

  if (
    evidenceReference !== undefined &&
    evidenceReference !== null &&
    typeof evidenceReference !== "string"
  ) {
    return res.status(400).json({
      success: false,
      error: "evidenceReference must be a string."
    });
  }

  const cleanIdentityId = identityId.trim();

  try {
    const identity = db.prepare(`
      SELECT id
      FROM identities
      WHERE id = ?
    `).get(cleanIdentityId);
    if (!identity) {
      return res.status(404).json({
        success: false,
        error: "Identity not found."
      });
    }

    if (!hasActiveOwnership(accountId, cleanIdentityId)) {
      return res.status(403).json({
        success: false,
        error: "Active identity ownership is required."
      });
    }

    const evidenceId = randomUUID();
    const submittedAt = new Date().toISOString();

    const cleanReference =
      typeof evidenceReference === "string" &&
      evidenceReference.trim()
        ? evidenceReference.trim()
        : null;

    const evidence = {
      id: evidenceId,
      identityId: cleanIdentityId,
      skill: skill.trim(),
      evidenceDescription: evidenceDescription.trim(),
      ...(cleanReference !== null
        ? { evidenceReference: cleanReference }
        : {}),
      status: "pending" as const,
      submittedAt
    };

    db.exec("BEGIN IMMEDIATE");

    try {
      db.prepare(`
        INSERT INTO trust_evidence (
          id,
          identity_id,
          skill,
          evidence_description,
          evidence_reference,
          status,
          submitted_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        evidence.id,
        evidence.identityId,
        evidence.skill,
        evidence.evidenceDescription,
        cleanReference,
        evidence.status,
        evidence.submittedAt
      );

      db.prepare(`
        INSERT INTO audit_records (
          id,
          evidence_id,
          action,
          actor_id,
          timestamp
        )
        VALUES (?, ?, ?, ?, ?)
      `).run(
        randomUUID(),
        evidence.id,
        "evidence_submitted",
        accountId,
        submittedAt
      );

      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    return res.status(201).json({
      success: true,
      message: "Trust evidence submitted successfully.",
      data: evidence
    });

  } catch (error) {
    console.error("Evidence submission error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to submit trust evidence."
    });
  }
});

// RETRIEVE EVIDENCE
router.get("/:id", authenticate, (req, res) => {
  const accountId = res.locals.accountId as string;
  const evidenceId = req.params.id;

  if (typeof evidenceId !== "string") {
    return res.status(400).json({
      success: false,
      error: "Invalid evidence ID."
    });
  }

  try {
    const row = db.prepare(`
      SELECT *
      FROM trust_evidence
      WHERE id = ?
    `).get(evidenceId) as EvidenceRow | undefined;

    if (!row) {
      return res.status(404).json({
        success: false,
        error: "Evidence record not found."
      });
    }

    if (!canAccessEvidence(accountId, row.identity_id)) {
      return res.status(403).json({
        success: false,
        error: "You are not authorized to access this evidence."
      });
    }

    return res.json({
      success: true,
      data: formatEvidence(row)
    });

  } catch (error) {
    console.error("Evidence retrieval error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to retrieve evidence."
    });
  }
});

// REVIEW EVIDENCE
router.post(
  "/:id/review",
  authenticate,
  requireReviewer,
  (req, res) => {
    const accountId = res.locals.accountId as string;
        const evidenceId = req.params.id;

    if (typeof evidenceId !== "string") {
      return res.status(400).json({
        success: false,
        error: "Invalid evidence ID."
      });
    }
    const { decision, reason } = req.body ?? {};

    if (decision !== "approved" && decision !== "rejected") {
      return res.status(400).json({
        success: false,
        error: "Decision must be approved or rejected."
      });
    }

    if (typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        success: false,
        error: "A review reason is required."
      });
    }

    
    const cleanReason = reason.trim();
    const reviewedAt = new Date().toISOString();

    try {
      db.exec("BEGIN IMMEDIATE");

      try {
        const existing = db.prepare(`
          SELECT id, identity_id, status
          FROM trust_evidence
          WHERE id = ?
        `).get(evidenceId) as {
          id: string;
          identity_id: string;
          status: string;
        } | undefined;

        if (!existing) {
          db.exec("ROLLBACK");

          return res.status(404).json({
            success: false,
            error: "Evidence record not found."
          });
        }

        if (hasActiveOwnership(accountId, existing.identity_id)) {
          db.exec("ROLLBACK");

          return res.status(403).json({
            success: false,
            error: "You cannot review evidence for your own identity."
          });
        }

        if (existing.status !== "pending") {
          db.exec("ROLLBACK");

          return res.status(409).json({
            success: false,
            error: "This evidence has already been reviewed."
          });
        }

        db.prepare(`
          UPDATE trust_evidence
          SET status = ?,
              verifier_id = ?,
              decision_reason = ?,
              reviewed_at = ?
          WHERE id = ?
            AND status = 'pending'
        `).run(
          decision,
          accountId,
          cleanReason,
          reviewedAt,
          evidenceId
        );

        db.prepare(`
          INSERT INTO audit_records (
            id,
            evidence_id,
            action,
            actor_id,
            reason,
            timestamp
          )
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          randomUUID(),
          evidenceId,
          decision === "approved"
            ? "evidence_approved"
            : "evidence_rejected",
          accountId,
          cleanReason,
          reviewedAt
        );

        db.exec("COMMIT");

      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }

      const row = db.prepare(`
        SELECT *
        FROM trust_evidence
        WHERE id = ?
      `).get(evidenceId) as EvidenceRow;

      return res.json({
        success: true,
        message: `Evidence ${decision} successfully.`,
        data: formatEvidence(row)
      });

    } catch (error) {
      console.error("Evidence review error:", error);

      return res.status(500).json({
        success: false,
        error: "Unable to review evidence."
      }); 
    }
  }
);

// RETRIEVE EVIDENCE AUDIT HISTORY
router.get("/:id/audit", authenticate, (req, res) => {
  const accountId = res.locals.accountId as string;
    const evidenceId = req.params.id;

  if (typeof evidenceId !== "string") {
    return res.status(400).json({
      success: false,
      error: "Invalid evidence ID."
    });
  }
 
  try {
    const evidence = db.prepare(`
      SELECT id, identity_id
      FROM trust_evidence
      WHERE id = ?
    `).get(evidenceId) as {
      id: string;
      identity_id: string;
    } | undefined;

    if (!evidence) {
      return res.status(404).json({
        success: false,
        error: "Evidence record not found."
      });
    }

    if (!canAccessEvidence(accountId, evidence.identity_id)) {
      return res.status(403).json({
        success: false,
        error: "You are not authorized to access this audit history."
      });
    }

    const history = db.prepare(`
      SELECT
        id,
        evidence_id,
        action,
        actor_id,
        reason,
        timestamp
      FROM audit_records
      WHERE evidence_id = ?
      ORDER BY timestamp ASC
    `).all(evidenceId) as {
      id: string;
      evidence_id: string;
      action: string;
      actor_id: string;
      reason: string | null;
      timestamp: string;
    }[];

    const auditRecords = history.map(record => ({
      id: record.id,
      evidenceId: record.evidence_id,
      action: record.action,
      actorId: record.actor_id,
      ...(record.reason !== null
        ? { reason: record.reason }
        : {}),
      timestamp: record.timestamp
    }));

    return res.json({
      success: true,
      data: auditRecords
    });

  } catch (error) {
    console.error("Audit retrieval error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to retrieve audit history."
    });
  }
});

export default router;
