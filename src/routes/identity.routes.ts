
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { db } from "../data/database.js";
import {
  authenticate,
  optionalAuthenticate
} from "../middleware/auth.middleware.js";

const router = Router();

// Register an economic identity in SQLite
  router.post("/", authenticate, (req, res) => {
  const { displayName, occupation, serviceArea, skills } = req.body ?? {};

  if (
    typeof displayName !== "string" ||
    typeof occupation !== "string" ||
    typeof serviceArea !== "string" ||
    !displayName.trim() ||
    !occupation.trim() ||
    !serviceArea.trim()
  ) {
    return res.status(400).json({
      success: false,
      error: "Display name, occupation and service area are required."
    });
  }

  if (
    skills !== undefined &&
    (!Array.isArray(skills) ||
      !skills.every((skill: unknown) => typeof skill === "string"))
  ) {
    return res.status(400).json({
      success: false,
      error: "Skills must be an array of strings."
    });
  }

  const identity = {
    id: randomUUID(),
    displayName: displayName.trim(),
    occupation: occupation.trim(),
    serviceArea: serviceArea.trim(),
    skills: (skills ?? []) as string[],
    verificationStatus: "self-declared" as const,
    createdAt: new Date().toISOString()
  };

  try {
    db.prepare(`
            INSERT INTO identities (
        id,
        display_name,
        occupation,
        service_area,
        skills_json,
        verification_status,
        created_at,
        created_by_account_id
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      identity.id,
      identity.displayName,
      identity.occupation,
      identity.serviceArea,
      JSON.stringify(identity.skills),
      identity.verificationStatus,
      identity.createdAt,
      res.locals.accountId
    );

    return res.status(201).json({
      success: true,
      data: identity
    });
  } catch (error) {
    console.error("Identity registration error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to register identity."
    });
  }
});

// Grant restricted identity profile access
router.post("/:id/access-grants", authenticate, (req, res) => {
  const identityId = req.params.id;
  if (typeof identityId !== "string" || !identityId.trim()) {
  return res.status(400).json({
    success: false,
    error: "A valid identity ID is required."
  });
}
  const ownerAccountId = res.locals.accountId as string;
  const { authorizedAccountId, reason } = req.body ?? {};

  if (
    typeof authorizedAccountId !== "string" ||
    !authorizedAccountId.trim() ||
    typeof reason !== "string" ||
    !reason.trim()
  ) {
    return res.status(400).json({
      success: false,
      error: "Authorized account ID and reason are required."
    });
  }

  if (authorizedAccountId === ownerAccountId) {
    return res.status(400).json({
      success: false,
      error: "You cannot grant access to yourself."
    });
  }

  try {
    const identity = db.prepare(`
      SELECT id, visibility
      FROM identities
      WHERE id = ?
    `).get(identityId) as {
      id: string;
      visibility: string;
    } | undefined;

    if (!identity || identity.visibility !== "restricted") {
      return res.status(404).json({
        success: false,
        error: "Restricted identity not found."
      });
    }

    const ownership = db.prepare(`
      SELECT id
      FROM identity_ownership
      WHERE identity_id = ?
        AND account_id = ?
        AND status = 'active'
      LIMIT 1
    `).get(identityId, ownerAccountId);

    if (!ownership) {
      return res.status(403).json({
        success: false,
        error: "Only the active identity owner can grant access."
      });
    }

    const recipient = db.prepare(`
      SELECT id
      FROM user_accounts
      WHERE id = ?
        AND status = 'active'
    `).get(authorizedAccountId);

    if (!recipient) {
      return res.status(404).json({
        success: false,
        error: "Authorized account not found."
      });
    }

    const grantId = randomUUID();
    const timestamp = new Date().toISOString();

    db.exec("BEGIN IMMEDIATE;");
   

try {
  db.prepare(`
    INSERT INTO identity_access_grants (
      id,
      identity_id,
      owner_account_id,
      authorized_account_id,
      scope,
      created_at
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    grantId,
    identityId,
    ownerAccountId,
    authorizedAccountId,
    "profile_read",
    timestamp
  );

  db.prepare(`
    INSERT INTO identity_access_audit_records (
      id,
      grant_id,
      action,
      actor_account_id,
      reason,
      timestamp
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    grantId,
    "access_granted",
    ownerAccountId,
    reason.trim(),
    timestamp
  );

  db.exec("COMMIT;");
} catch (transactionError) {
  if (db.isTransaction) {
    db.exec("ROLLBACK;");
  }

  throw transactionError;
}

    return res.status(201).json({
      success: true,
      message: "Restricted profile access granted.",
      data: {
        grantId,
        identityId,
        authorizedAccountId,
        scope: "profile_read",
        createdAt: timestamp
      }
    });
  } catch (error) {
    console.error("Identity access grant error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to grant identity access."
    });
  }
});
// Revoke restricted identity profile access
router.post(
  "/:id/access-grants/:grantId/revoke",
  authenticate,
  (req, res) => {
    const identityId = req.params.id;
    const grantId = req.params.grantId;

    if (
  typeof identityId !== "string" ||
  !identityId.trim() ||
  typeof grantId !== "string" ||
  !grantId.trim()
) {
  return res.status(400).json({
    success: false,
    error: "Valid identity and grant IDs are required."
  });
}
    const ownerAccountId = res.locals.accountId as string;
    const { reason } = req.body ?? {};

    if (typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        success: false,
        error: "A revocation reason is required."
      });
    }

    try {
      const ownership = db.prepare(`
        SELECT id
        FROM identity_ownership
        WHERE identity_id = ?
          AND account_id = ?
          AND status = 'active'
        LIMIT 1
      `).get(identityId, ownerAccountId);

      if (!ownership) {
        return res.status(403).json({
          success: false,
          error: "Only the active identity owner can revoke access."
        });
      }

      const grant = db.prepare(`
        SELECT id, revoked_at
        FROM identity_access_grants
        WHERE id = ?
          AND identity_id = ?
          AND owner_account_id = ?
      `).get(grantId, identityId, ownerAccountId) as {
        id: string;
        revoked_at: string | null;
      } | undefined;

      if (!grant) {
        return res.status(404).json({
          success: false,
          error: "Access grant not found."
        });
      }

      if (grant.revoked_at !== null) {
        return res.status(409).json({
          success: false,
          error: "Access grant has already been revoked."
        });
      }

      const timestamp = new Date().toISOString();

      db.exec("BEGIN IMMEDIATE;");

try {
  const updateResult = db.prepare(`
    UPDATE identity_access_grants
    SET revoked_at = ?
    WHERE id = ?
      AND identity_id = ?
      AND owner_account_id = ?
      AND revoked_at IS NULL
  `).run(timestamp, grantId, identityId, ownerAccountId);

  if (Number(updateResult.changes) !== 1) {
    throw new Error("ACCESS_GRANT_ALREADY_REVOKED");
  }

  db.prepare(`
    INSERT INTO identity_access_audit_records (
      id,
      grant_id,
      action,
      actor_account_id,
      reason,
      timestamp
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    grantId,
    "access_revoked",
    ownerAccountId,
    reason.trim(),
    timestamp
  );

  db.exec("COMMIT;");
} catch (transactionError) {
  if (db.isTransaction) {
    db.exec("ROLLBACK;");
  }

  if (
    transactionError instanceof Error &&
    transactionError.message === "ACCESS_GRANT_ALREADY_REVOKED"
  ) {
    return res.status(409).json({
      success: false,
      error: "Access grant has already been revoked."
    });
  }

  throw transactionError;
}
      return res.json({
        success: true,
        message: "Restricted profile access revoked.",
        data: {
          grantId,
          identityId,
          revokedAt: timestamp
        }
      });
    } catch (error) {
      console.error("Identity access revocation error:", error);

      return res.status(500).json({
        success: false,
        error: "Unable to revoke identity access."
      });
    }
  }
);


// Retrieve an economic identity from SQLite
router.get("/:id", optionalAuthenticate, (req, res) => {
  try {
    const identityId = req.params.id;

    if (typeof identityId !== "string" || !identityId.trim()) {
      return res.status(400).json({
        success: false,
        error: "A valid identity ID is required."
      });
    }

    const row = db.prepare(`
      SELECT
        id,
        display_name,
        occupation,
        service_area,
        skills_json,
        verification_status,
        created_at,
        visibility
      FROM identities
      WHERE id = ?
    `).get(identityId) as {
      id: string;
      display_name: string;
      occupation: string;
      service_area: string;
      skills_json: string;
      verification_status: string;
      created_at: string;
      visibility: string;
    } | undefined;

    if (!row) {
      return res.status(404).json({
        success: false,
        error: "Identity not found."
      });
    }

    const accountId = res.locals.accountId as string | undefined;

    const hasOwnership =
      accountId !== undefined &&
      Boolean(
        db.prepare(`
          SELECT id
          FROM identity_ownership
          WHERE account_id = ?
            AND identity_id = ?
            AND status = 'active'
          LIMIT 1
        `).get(accountId, row.id)
      );

    let decision: "allowed" | "denied" = "denied";

    let accessBasis:
      | "public"
      | "owner"
      | "active_grant"
      | "none" = "none";

    // PUBLIC identities can be viewed by anyone.
    if (row.visibility === "public") {
      decision = "allowed";
      accessBasis = "public";
    }

    // PRIVATE identities require active ownership.
    else if (row.visibility === "private") {
      if (hasOwnership) {
        decision = "allowed";
        accessBasis = "owner";
      }
    }

    // RESTRICTED identities require ownership or an active grant.
    else if (row.visibility === "restricted") {
      if (hasOwnership) {
        decision = "allowed";
        accessBasis = "owner";
      } else {
        const hasActiveGrant =
          accountId !== undefined &&
          Boolean(
            db.prepare(`
              SELECT g.id
              FROM identity_access_grants g
              INNER JOIN identity_ownership o
                ON o.identity_id = g.identity_id
                AND o.account_id = g.owner_account_id
                AND o.status = 'active'
              WHERE g.identity_id = ?
                AND g.authorized_account_id = ?
                AND g.scope = 'profile_read'
                AND g.revoked_at IS NULL
              LIMIT 1
            `).get(row.id, accountId)
          );

        if (hasActiveGrant) {
          decision = "allowed";
          accessBasis = "active_grant";
        }
      }
    }

    // Unknown visibility values remain denied by default.
    const identity = decision === "allowed"
      ? {
          id: row.id,
          displayName: row.display_name,
          occupation: row.occupation,
          serviceArea: row.service_area,
          skills: JSON.parse(row.skills_json) as string[],
          verificationStatus: row.verification_status,
          createdAt: row.created_at
        }
      : null;

    // Record the access decision before returning a response.
    const eventId = randomUUID();
    const requestId = randomUUID();
    const createdAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO identity_access_events (
        id,
        identity_id,
        actor_account_id,
        event_type,
        decision,
        access_basis,
        request_id,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      eventId,
      row.id,
      accountId ?? null,
      "identity_view",
      decision,
      accessBasis,
      requestId,
      createdAt
    );

    if (!identity) {
      return res.status(404).json({
        success: false,
        error: "Identity not found."
      });
    }

    return res.json({
      success: true,
      data: identity
    });
  } catch (error) {
    console.error("Identity retrieval error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to retrieve identity."
    });
  }
});
export default router;
