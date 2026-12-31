import { Router } from "express";
import { randomUUID } from "node:crypto";
import { db } from "../data/database.js";
import { authenticate } from "../middleware/auth.middleware.js";

const router = Router();

router.post("/register", authenticate, (req, res) => {
  const accountId = res.locals.accountId;

  const {
    businessName,
    businessActivity,
    businessType,
    businessSize,
    businessLocation,
    registrationLanguage
  } = req.body ?? {};

  if (typeof accountId !== "string" || !accountId) {
    return res.status(401).json({
      success: false,
      error: "Authentication required."
    });
  }

  const requiredFields = [
    businessName,
    businessActivity,
    businessType,
    businessLocation
  ];

  if (
    !requiredFields.every(
      value =>
        typeof value === "string" &&
        value.trim().length > 0
    )
  ) {
    return res.status(400).json({
      success: false,
      error: "Business name, activity, type and location are required."
    });
  }

  if (
    typeof businessSize !== "string" ||
    !["micro", "small", "medium"].includes(businessSize)
  ) {
    return res.status(400).json({
      success: false,
      error: "Business size must be micro, small or medium."
    });
  }

  if (
    typeof registrationLanguage !== "string" ||
    !["en", "fil"].includes(registrationLanguage)
  ) {
    return res.status(400).json({
      success: false,
      error: "Registration language must be en or fil."
    });
  }

  const normalized = {
    businessName: businessName.trim(),
    businessActivity: businessActivity.trim(),
    businessType: businessType.trim(),
    businessSize,
    businessLocation: businessLocation.trim(),
    registrationLanguage
  };

  if (
    normalized.businessName.length > 200 ||
    normalized.businessActivity.length > 500 ||
    normalized.businessType.length > 100 ||
    normalized.businessLocation.length > 300
  ) {
    return res.status(400).json({
      success: false,
      error: "One or more business fields exceed the allowed length."
    });
  }

  const identityId = randomUUID();
  const ownershipId = randomUUID();
  const now = new Date().toISOString();

  let transactionStarted = false;

  try {
    db.exec("BEGIN IMMEDIATE;");
    transactionStarted = true;

    db.prepare(`
      INSERT INTO identities (
        id,
        display_name,
        occupation,
        service_area,
        skills_json,
        verification_status,
        created_at,
        created_by_account_id,
        entity_type
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      identityId,
      normalized.businessName,
      normalized.businessActivity,
      normalized.businessLocation,
      JSON.stringify([]),
      "self-declared",
      now,
      accountId,
      "business"
    );

    db.prepare(`
      INSERT INTO business_profiles (
        identity_id,
        business_name,
        business_activity,
        business_type,
        business_size,
        business_location,
        registration_language,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      identityId,
      normalized.businessName,
      normalized.businessActivity,
      normalized.businessType,
      normalized.businessSize,
      normalized.businessLocation,
      normalized.registrationLanguage,
      now,
      now
    );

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
      ownershipId,
      accountId,
      identityId,
      "pending",
      "manual_review",
      now
    );

    db.exec("COMMIT;");
    transactionStarted = false;

    return res.status(201).json({
      success: true,
      message: "Business registration submitted for ownership review.",
      data: {
        identityId,
        ownershipId,
        entityType: "business",
        verificationStatus: "self-declared",
        ownershipStatus: "pending",
        registrationLanguage: normalized.registrationLanguage
      }
    });

  } catch (error) {
    if (transactionStarted) {
      try {
        db.exec("ROLLBACK;");
      } catch (rollbackError) {
        console.error("MSME registration rollback error:", rollbackError);
      }
    }

    const message = error instanceof Error ? error.message : "";

    if (message.includes("UNIQUE constraint failed")) {
      return res.status(409).json({
        success: false,
        error: "An ownership claim already exists for this identity."
      });
    }

    console.error("MSME registration error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to register business."
    });
  }
});

export default router;