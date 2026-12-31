
import { Router } from "express";
import {
  randomUUID,
  randomBytes,
  randomInt,
  createHash,
  createHmac,
  scrypt,
  timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";
import { db } from "../data/database.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { rateLimit } from "express-rate-limit";
import { deliverVerification } from "../services/verification-delivery.js";

const router = Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many authentication attempts. Please try again later."
  }
});
const verificationAttemptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many verification attempts. Please try again later."
  }
});

const verificationRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many verification requests. Please try again later."
  }
});
const scryptAsync = promisify(scrypt);

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
let dummyPasswordHash: string;

const dummyPasswordHashReady = hashPassword(
  randomBytes(32).toString("hex")
).then((hash) => {
  dummyPasswordHash = hash;
});

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = await scryptAsync(password, salt, 64) as Buffer;

  return `${salt}:${derivedKey.toString("hex")}`;
}

async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const [salt, keyHex] = storedHash.split(":");

  if (!salt || !keyHex || !/^[0-9a-f]{128}$/i.test(keyHex)) {
    return false;
  }

  const expectedKey = Buffer.from(keyHex, "hex");
  const derivedKey = await scryptAsync(password, salt, 64) as Buffer;

  return timingSafeEqual(expectedKey, derivedKey);
}

const configuredContactSecret =
  process.env.CONTACT_VERIFICATION_SECRET;

if (
  typeof configuredContactSecret !== "string" ||
  !/^[0-9a-fA-F]{64}$/.test(configuredContactSecret)
) {
  throw new Error(
    "CONTACT_VERIFICATION_SECRET must be a 32-byte hexadecimal secret."
  );
}

const CONTACT_VERIFICATION_SECRET: string = configuredContactSecret;

const EMAIL_CHALLENGE_DURATION_MS = 30 * 60 * 1000;
const SMS_CHALLENGE_DURATION_MS = 5 * 60 * 1000;
const MAX_CHALLENGE_ATTEMPTS = 5;

function hashVerificationSecret(
  accountId: string,
  channel: "email" | "sms",
  secret: string
): string {
  return createHmac("sha256", CONTACT_VERIFICATION_SECRET)
    .update(`${accountId}:${channel}:${secret}`)
    .digest("hex");
}

function createVerificationSecret(
  channel: "email" | "sms"
): string {
  return channel === "email"
    ? randomBytes(32).toString("hex")
    : randomInt(0, 1_000_000).toString().padStart(6, "0");
}
type AccountSecurityEvent =
  | "verification_requested"
  | "verification_succeeded"
  | "verification_failed"
  | "verification_delivery_failed";

function recordAccountSecurityEvent(
  accountId: string,
  eventType: AccountSecurityEvent,
  channel: VerificationChannel
): void {
  db.prepare(`
    INSERT INTO account_security_audit_records (
      id,
      account_id,
      event_type,
      channel,
      created_at
    )
    VALUES (?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    accountId,
    eventType,
    channel,
    new Date().toISOString()
  );
}
// REGISTER ACCOUNT — CONTACT VERIFICATION REQUIRED
router.post("/register", authLimiter, async (req, res) => {
  try {
    const rawEmail = req.body.email;
    const rawPhone = req.body.phone;
    const password = req.body.password;
    const verificationMethod = req.body.verificationMethod;

    if (
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128
    ) {
      return res.status(400).json({
        success: false,
        error: "Password must contain between 12 and 128 characters."
      });
    }

    const email =
      typeof rawEmail === "string"
        ? rawEmail.trim().toLowerCase()
        : null;

    const phone =
      typeof rawPhone === "string"
        ? rawPhone.trim()
        : null;

    if (email === "" || phone === "") {
      return res.status(400).json({
        success: false,
        error: "Contact fields cannot be empty."
      });
    }

    const hasEmail = email !== null;
    const hasPhone = phone !== null;

    if (!hasEmail && !hasPhone) {
      return res.status(400).json({
        success: false,
        error: "Provide an email address, mobile number, or both."
      });
    }

    if (
      email !== null &&
      (
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      )
    ) {
      return res.status(400).json({
        success: false,
        error: "Please provide a valid email address."
      });
    }

    if (
      phone !== null &&
      !/^\+[1-9]\d{7,14}$/.test(phone)
    ) {
      return res.status(400).json({
        success: false,
        error: "Mobile number must use international E.164 format."
      });
    }

    if (
      verificationMethod !== "email" &&
      verificationMethod !== "sms"
    ) {
      return res.status(400).json({
        success: false,
        error: "Choose email or sms as the verification method."
      });
    }

    if (
      (verificationMethod === "email" && !hasEmail) ||
      (verificationMethod === "sms" && !hasPhone)
    ) {
      return res.status(400).json({
        success: false,
        error: "The selected verification method requires its contact detail."
      });
    }

    const passwordHash = await hashPassword(password);
    const accountId = randomUUID();
    const challengeId = randomUUID();
    const secret = createVerificationSecret(verificationMethod);
    const now = new Date();
    const createdAt = now.toISOString();

    const duration =
      verificationMethod === "email"
        ? EMAIL_CHALLENGE_DURATION_MS
        : SMS_CHALLENGE_DURATION_MS;

    const expiresAt = new Date(
      now.getTime() + duration
    ).toISOString();

    const destination =
      verificationMethod === "email" ? email! : phone!;

    const secretHash = hashVerificationSecret(
      accountId,
      verificationMethod,
      secret
    );

    
    db.exec("BEGIN IMMEDIATE");

    try {
      db.prepare(`
        INSERT INTO user_accounts (
          id,
          email,
          phone_e164,
          password_hash,
          status,
          registration_version,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, 'active', 2, ?, ?)
      `).run(
        accountId,
        email,
        phone,
        passwordHash,
        createdAt,
        createdAt
      );

      db.prepare(`
        INSERT INTO contact_verification_challenges (
          id,
          account_id,
          channel,
          contact_value,
          secret_hash,
          created_at,
          expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        challengeId,
        accountId,
        verificationMethod,
        destination,
        secretHash,
        createdAt,
        expiresAt
      );

      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }




    const verificationUrl =
      verificationMethod === "email"
        ? `http://localhost:3001/api/auth/verify-email?accountId=${encodeURIComponent(accountId)}&token=${encodeURIComponent(secret)}`
        : undefined;

        try {
      await deliverVerification({
        channel: verificationMethod,
        destination,
        secret,
        ...(verificationUrl ? { verificationUrl } : {})
      });
    } catch (deliveryError) {
      console.error("Verification delivery error:", deliveryError);

      return res.status(503).json({
        success: false,
        accountCreated: true,
        account: {
          id: accountId,
          email,
          phone
        },
        verification: {
          channel: verificationMethod,
          expiresAt
        },
        error: "Account created, but verification delivery is unavailable. Verification must be restored before logging in."
      });
    }

    return res.status(201).json({
      success: true,
      message: "Account created. Complete contact verification before logging in.",
      account: {
        id: accountId,
        email,
        phone
      },
      verification: {
        channel: verificationMethod,
        expiresAt,
        message: "Check your selected contact method for verification instructions."
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    if (message.includes("UNIQUE constraint failed")) {
      return res.status(409).json({
        success: false,
        error: "The supplied email address or mobile number is already registered."
      });
    }

    console.error("Registration error:", error);

    return res.status(500).json({
      success: false,
      error: "Account registration failed."
    });
  }
});

// LOGIN
type VerificationChannel = "email" | "sms";
// VERIFY EMAIL
router.get("/verify-email", verificationAttemptLimiter, (req, res) => {
  const accountId = String(req.query.accountId ?? "");
  const token = String(req.query.token ?? "");

  if (
    !/^[0-9a-f-]{36}$/i.test(accountId) ||
    !/^[0-9a-f]{64}$/i.test(token)
  ) {
    return res.status(400).json({
      success: false,
      error: "Invalid or expired verification link."
    });
  }

  try {
    const verified = verifyContactChallenge(
      accountId,
      "email",
      token
    );

    if (!verified) {
      return res.status(400).json({
        success: false,
        error: "Invalid or expired verification link."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Email address successfully verified."
    });
  } catch (error) {
    console.error("Email verification error:", error);

    return res.status(500).json({
      success: false,
      error: "Email verification could not be completed."
    });
  }
});
// VERIFY SMS
router.post("/verify-sms", verificationAttemptLimiter, (req, res) => {
  const accountId = String(req.body.accountId ?? "");
  const otp = String(req.body.otp ?? "");

  if (
    !/^[0-9a-f-]{36}$/i.test(accountId) ||
    !/^\d{6}$/.test(otp)
  ) {
    return res.status(400).json({
      success: false,
      error: "Invalid or expired verification code."
    });
  }

  try {
    const verified = verifyContactChallenge(
      accountId,
      "sms",
      otp
    );

    if (!verified) {
      return res.status(400).json({
        success: false,
        error: "Invalid or expired verification code."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Mobile number successfully verified."
    });
  } catch (error) {
    console.error("SMS verification error:", error);

    return res.status(500).json({
      success: false,
      error: "Mobile verification could not be completed."
    });
  }
});


// REQUEST VERIFICATION FOR SECOND CONTACT
router.post(
  "/request-contact-verification",
  authenticate,
  verificationRequestLimiter,
  async (req, res) => {
    const channel = req.body?.channel as VerificationChannel;
    const accountId = res.locals.accountId as string;

    if (channel !== "email" && channel !== "sms") {
      return res.status(400).json({
        success: false,
        error: "Choose either email or sms."
      });
    }

    let destination: string;
    let secret: string;
    let challengeId: string;
    let expiresAt: string;

    try {
      db.exec("BEGIN IMMEDIATE");

      try {
        const account = db.prepare(`
          SELECT
            email,
            phone_e164,
            email_verified_at,
            phone_verified_at
          FROM user_accounts
          WHERE id = ?
            AND status = 'active'
        `).get(accountId) as {
          email: string | null;
          phone_e164: string | null;
          email_verified_at: string | null;
          phone_verified_at: string | null;
        } | undefined;

        if (!account) {
          db.exec("COMMIT");
          return res.status(404).json({
            success: false,
            error: "Account not found."
          });
        }

        const contact = channel === "email"
          ? account.email
          : account.phone_e164;

        const alreadyVerified = channel === "email"
          ? account.email_verified_at
          : account.phone_verified_at;

        if (alreadyVerified) {
          db.exec("COMMIT");
          return res.status(409).json({
            success: false,
            error: "This contact method is already verified."
          });
        }

        if (!contact) {
          db.exec("COMMIT");
          return res.status(400).json({
            success: false,
            error: "This contact method is not registered."
          });
        }

        const latestRequest = db.prepare(`
          SELECT created_at
          FROM contact_verification_challenges
          WHERE account_id = ?
            AND channel = ?
          ORDER BY created_at DESC
          LIMIT 1
        `).get(accountId, channel) as {
          created_at: string;
        } | undefined;

        if (latestRequest) {
          const elapsed =
            Date.now() - Date.parse(latestRequest.created_at);

          if (elapsed < 60_000) {
            const retryAfter = Math.ceil(
              (60_000 - elapsed) / 1000
            );

            db.exec("COMMIT");

            return res.status(429).json({
              success: false,
              error: "Please wait before requesting another verification message.",
              retryAfterSeconds: retryAfter
            });
          }
        }

        const now = new Date();
        const createdAt = now.toISOString();

        secret = createVerificationSecret(channel);
        challengeId = randomUUID();
        destination = contact;

        expiresAt = new Date(
          now.getTime() +
          (channel === "email"
            ? EMAIL_CHALLENGE_DURATION_MS
            : SMS_CHALLENGE_DURATION_MS)
        ).toISOString();

        // Consume any previous outstanding challenge.
        db.prepare(`
          UPDATE contact_verification_challenges
          SET consumed_at = ?
          WHERE account_id = ?
            AND channel = ?
            AND consumed_at IS NULL
        `).run(createdAt, accountId, channel);

        db.prepare(`
          INSERT INTO contact_verification_challenges (
            id,
            account_id,
            channel,
            contact_value,
            secret_hash,
            created_at,
            expires_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          challengeId,
          accountId,
          channel,
          destination,
          hashVerificationSecret(accountId, channel, secret),
          createdAt,
          expiresAt
        );

        recordAccountSecurityEvent(
          accountId,
          "verification_requested",
          channel
        );

        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }

      const verificationUrl = channel === "email"
        ? `http://localhost:3001/api/auth/verify-email?accountId=${encodeURIComponent(accountId)}&token=${encodeURIComponent(secret)}`
        : undefined;

      try {
        await deliverVerification({
          channel,
          destination,
          secret,
          ...(verificationUrl ? { verificationUrl } : {})
        });
      } catch (deliveryError) {
        console.error(
          "Second-contact verification delivery error:",
          deliveryError
        );

        db.exec("BEGIN IMMEDIATE");

        try {
          db.prepare(`
            UPDATE contact_verification_challenges
            SET consumed_at = ?
            WHERE id = ?
              AND consumed_at IS NULL
          `).run(new Date().toISOString(), challengeId);

          recordAccountSecurityEvent(
            accountId,
            "verification_delivery_failed",
            channel
          );

          db.exec("COMMIT");
        } catch (auditError) {
          db.exec("ROLLBACK");
          console.error("Delivery failure audit error:", auditError);
        }

        return res.status(503).json({
          success: false,
          error: "Verification delivery is unavailable. Please try again later."
        });
      }

      return res.status(200).json({
        success: true,
        message: "Verification message sent.",
        verification: {
          channel,
          expiresAt
        }
      });
    } catch (error) {
      console.error(
        "Second-contact verification request error:",
        error
      );

      return res.status(500).json({
        success: false,
        error: "Verification request could not be completed."
      });
    }
  }
);

function verifyContactChallenge(
  accountId: string,
  channel: VerificationChannel,
  secret: string
): boolean {
  db.exec("BEGIN IMMEDIATE");

  try {
    const challenge = db.prepare(`
      SELECT
        id,
        contact_value,
        secret_hash,
        expires_at,
        failed_attempts
      FROM contact_verification_challenges
      WHERE account_id = ?
        AND channel = ?
        AND consumed_at IS NULL
      LIMIT 1
    `).get(accountId, channel) as {
      id: string;
      contact_value: string;
      secret_hash: string;
      expires_at: string;
      failed_attempts: number;
    } | undefined;

    if (!challenge) {
      db.exec("COMMIT");
      return false;
    }

    const now = new Date().toISOString();

    if (
      Date.parse(challenge.expires_at) <= Date.now() ||
      challenge.failed_attempts >= MAX_CHALLENGE_ATTEMPTS
    ) {
      db.prepare(`
        UPDATE contact_verification_challenges
        SET consumed_at = ?
        WHERE id = ?
          AND consumed_at IS NULL
      `).run(now, challenge.id);
      
            recordAccountSecurityEvent(
        accountId,
        "verification_failed",
        channel
      );
      db.exec("COMMIT");
      return false;
    }

    const validFormat = channel === "email"
      ? /^[0-9a-f]{64}$/i.test(secret)
      : /^\d{6}$/.test(secret);

    const suppliedHash = hashVerificationSecret(
      accountId,
      channel,
      validFormat ? secret : "invalid"
    );

    const expectedBuffer = Buffer.from(
      challenge.secret_hash,
      "hex"
    );

    const suppliedBuffer = Buffer.from(suppliedHash, "hex");

    const matches =
      validFormat &&
      expectedBuffer.length === 32 &&
      suppliedBuffer.length === 32 &&
      timingSafeEqual(expectedBuffer, suppliedBuffer);

    if (!matches) {
      db.prepare(`
        UPDATE contact_verification_challenges
        SET
          failed_attempts = failed_attempts + 1,
          consumed_at = CASE
            WHEN failed_attempts + 1 >= ?
            THEN ?
            ELSE consumed_at
          END
        WHERE id = ?
          AND consumed_at IS NULL
          AND failed_attempts < ?
      `).run(
        MAX_CHALLENGE_ATTEMPTS,
        now,
        challenge.id,
        MAX_CHALLENGE_ATTEMPTS
      );
            recordAccountSecurityEvent(
        accountId,
        "verification_failed",
        channel
      );

      db.exec("COMMIT");
      return false;
    }

    const accountUpdate = channel === "email"
      ? db.prepare(`
          UPDATE user_accounts
          SET email_verified_at = ?, updated_at = ?
          WHERE id = ? AND email = ?
        `).run(now, now, accountId, challenge.contact_value)
      : db.prepare(`
          UPDATE user_accounts
          SET phone_verified_at = ?, updated_at = ?
          WHERE id = ? AND phone_e164 = ?
        `).run(now, now, accountId, challenge.contact_value);

    if (Number(accountUpdate.changes) !== 1) {
      db.prepare(`
        UPDATE contact_verification_challenges
        SET consumed_at = ?
        WHERE id = ?
          AND consumed_at IS NULL
      `).run(now, challenge.id);
             recordAccountSecurityEvent(
        accountId,
        "verification_failed",
        channel
      );
      db.exec("COMMIT");
      return false;
    }

    const challengeUpdate = db.prepare(`
      UPDATE contact_verification_challenges
      SET consumed_at = ?
      WHERE id = ?
        AND consumed_at IS NULL
    `).run(now, challenge.id);

    if (Number(challengeUpdate.changes) !== 1) {
      throw new Error("Verification challenge could not be consumed.");
    }

      recordAccountSecurityEvent(
      accountId,
      "verification_succeeded",
      channel
    );

    db.exec("COMMIT");
    return true;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

router.post("/login", authLimiter, async (req, res) => {
  try {
        const identifier = String(
      req.body.identifier ?? req.body.email ?? ""
    ).trim();

    const password = req.body.password;

    const isEmail = identifier.includes("@");
    const normalizedIdentifier = isEmail
      ? identifier.toLowerCase()
      : identifier;

    const validIdentifier = isEmail
      ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedIdentifier)
      : /^\+[1-9]\d{7,14}$/.test(normalizedIdentifier);

    if (
      !validIdentifier ||
      typeof password !== "string" ||
      password.length === 0 ||
      password.length > 128
    ) {
      return res.status(400).json({
        success: false,
        error: "A valid email address or E.164 mobile number and password are required."
      });
    }

    const account = (isEmail
      ? db.prepare(`
          SELECT
            id,
            email,
            password_hash,
            status,
            registration_version,
            email_verified_at,
            phone_verified_at
          FROM user_accounts
          WHERE email = ?
        `).get(normalizedIdentifier)
      : db.prepare(`
          SELECT
            id,
            email,
            password_hash,
            status,
            registration_version,
            email_verified_at,
            phone_verified_at
          FROM user_accounts
          WHERE phone_e164 = ?
        `).get(normalizedIdentifier)
    ) as {
      id: string;
      email: string | null;
      password_hash: string;
      status: string;
      registration_version: number;
      email_verified_at: string | null;
      phone_verified_at: string | null;
    } | undefined;

    await dummyPasswordHashReady;

    const passwordHashToVerify =
      account && account.status === "active"
        ? account.password_hash
        : dummyPasswordHash;

    const passwordIsValid = await verifyPassword(
      password,
      passwordHashToVerify
    );

    if (!account || account.status !== "active" || !passwordIsValid) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password."
      });
    }
        if (account.registration_version === 2) {
      const contactVerified = isEmail
        ? account.email_verified_at !== null
        : account.phone_verified_at !== null;

      if (!contactVerified) {
        return res.status(403).json({
          success: false,
          error: "Please verify the contact method used for login before accessing your account."
        });
      }
    }
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + SESSION_DURATION_MS
    ).toISOString();

    db.prepare(`
      INSERT INTO user_sessions (
        token_hash, account_id, created_at, expires_at
      )
      VALUES (?, ?, ?, ?)
    `).run(tokenHash, account.id, now.toISOString(), expiresAt);

    return res.json({
      success: true,
      message: "Login successful.",
      token,
      expiresAt,
      account: {
        id: account.id,
        email: account.email
      }
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      error: "Login failed."
    });
  }
});
// LOGOUT — REVOKE CURRENT SESSION
router.post("/logout", authenticate, (req, res) => {
  try {
    const authorization = req.get("authorization");

    if (!authorization || !authorization.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        error: "Authentication required."
      });
    }

    const token = authorization.slice(7).trim();

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const result = db.prepare(`
      UPDATE user_sessions
      SET revoked_at = ?
      WHERE token_hash = ?
      AND account_id = ?
      AND revoked_at IS NULL
    `).run(
  new Date().toISOString(),
  tokenHash,
  res.locals.accountId 
);

    if (result.changes !== 1) {
      return res.status(401).json({
        success: false,
        error: "Session could not be revoked."
      });
    }

    return res.json({
      success: true,
      message: "Logged out successfully."
    });
  } catch (error) {
    console.error("Logout error:", error);

    return res.status(500).json({
      success: false,
      error: "Logout failed."
    });
  }
});
// CHANGE PASSWORD — REVOKE ALL ACCOUNT SESSIONS
router.post("/change-password", authenticate, async (req, res) => {
  try {
    const accountId = res.locals.accountId;
    const currentPassword = req.body.currentPassword;
    const newPassword = req.body.newPassword;

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string"
    ) {
      return res.status(400).json({
        success: false,
        error: "Current and new passwords are required."
      });
    }

    if (
      newPassword.length < 12 ||
      newPassword.length > 128
    ) {
      return res.status(400).json({
        success: false,
        error: "New password must contain between 12 and 128 characters."
      });
    }

    const account = db.prepare(`
      SELECT password_hash
      FROM user_accounts
      WHERE id = ?
        AND status = 'active'
    `).get(accountId) as {
      password_hash: string;
    } | undefined;

    if (!account) {
      return res.status(401).json({
        success: false,
        error: "Account is unavailable."
      });
    }

    const passwordIsValid = await verifyPassword(
      currentPassword,
      account.password_hash
    );

    if (!passwordIsValid) {
      return res.status(401).json({
        success: false,
        error: "Current password is incorrect."
      });
    }

    const samePassword = await verifyPassword(
      newPassword,
      account.password_hash
    );

    if (samePassword) {
      return res.status(400).json({
        success: false,
        error: "New password must be different from the current password."
      });
    }

    const newPasswordHash = await hashPassword(newPassword);
    const now = new Date().toISOString();

    db.exec("BEGIN IMMEDIATE");

    try {
      const passwordUpdate = db.prepare(`
        UPDATE user_accounts
        SET password_hash = ?,
            updated_at = ?
        WHERE id = ?
          AND password_hash = ?
          AND status = 'active'
      `).run(
        newPasswordHash,
        now,
        accountId,
        account.password_hash
      );

      if (Number(passwordUpdate.changes) !== 1) {
        db.exec("ROLLBACK");

        return res.status(409).json({
          success: false,
          error: "Password could not be changed because the account was modified. Please try again."
        });
      }

      db.prepare(`
        UPDATE user_sessions
        SET revoked_at = ?
        WHERE account_id = ?
          AND revoked_at IS NULL
      `).run(now, accountId);

      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    return res.json({
      success: true,
      message: "Password changed successfully. All sessions have been revoked. Please log in again."
    });

  } catch (error) {
    console.error("Password change error:", error);

    return res.status(500).json({
      success: false,
      error: "Password change failed."
    });
  }
});
export default router;
