
import "dotenv/config";
import express from "express";
import identityRoutes from "./routes/identity.routes.js";
import trustRoutes from "./routes/trust.routes.js";
import authRoutes from "./routes/auth.routes.js";
import ownershipRoutes from "./routes/ownership.routes.js";
import { authenticate } from "./middleware/auth.middleware.js";
import helmet from "helmet";
import msmeRoutes from "./routes/msme.routes.js";
import queueRoutes from "./routes/queue.routes.js";
import businessRoutes from "./routes/business.routes.js";
import chatRoutes from "./routes/chat.routes.js";
import messengerRoutes, { startMessengerAlerts } from "./routes/messenger.routes.js";


const app = express();
const PORT = process.env.PORT || 3001;

// Before express.json: the signature check needs the raw body.
app.use("/webhooks/messenger", messengerRoutes);

app.use(express.json({ limit: "100kb" }));
app.use(helmet());




app.get("/", (_req, res) => {
  res.json({
    name: "Identity and Trust API",
    version: "0.3.0",
    status: "running"
  });
});

app.get("/health", (_req, res) => {
  res.json({
    status: "healthy"
  });
});

// Authentication
app.use("/api/auth", authRoutes);

// Protected account information
app.get("/api/auth/me", authenticate, (_req, res) => {
  res.json({
    success: true,
    message: "Authenticated successfully.",
    accountId: res.locals.accountId
  });
});

// Identity profiles
app.use("/api/identities", identityRoutes);

// Trust and evidence
app.use("/api/trust", trustRoutes);

// Identity ownership claim
app.use("/api/ownership", ownershipRoutes);

// MSME registration
app.use("/api/msme", msmeRoutes);

// Services, hours and queue
app.use("/api/queue", queueRoutes);

// Businesses, staff and bookings
app.use("/api/business", businessRoutes);

// Local test chat
if (process.env.NODE_ENV === "development") {
  app.use("/api/chat", chatRoutes);
}

app.listen(PORT, () => {
  startMessengerAlerts();
  console.log(`Identity and Trust API running on port ${PORT}`);
});
