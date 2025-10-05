const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

// ✅ Point to project root .env
const envPath = path.resolve(__dirname, "../.env");
console.log(
  "🔍 Looking for .env at:",
  envPath,
  fs.existsSync(envPath) ? "✅ Found" : "❌ Not Found"
);

// ✅ Load environment variables from root .env
require("dotenv").config({ path: envPath });

// Debug log to confirm .env is loaded
console.log("🔑 JWT_SECRET in app.js:", process.env.JWT_SECRET);

// ✅ Import routes
const authRoutes = require("./routes/auth");
const walletRoutes = require("./routes/wallet");
const withdrawalRoutes = require("./routes/withdrawals");
const mpesaRoutes = require("./routes/mpesa");
const aiRoutes = require("./routes/ai");
const communicationRoutes = require("./routes/communication");
const twilioRoutes = require("./routes/twilio");
const webhookRoutes = require("./routes/webhooks");
const adminRoutes = require("./routes/admin");
const billPayRoutes = require("./routes/billpay");
const honeypotRoutes = require("./routes/honeypot");

// ✅ Import centralized security config
const { applySecurity } = require("./middlewares/security");

const app = express();

// ✅ Debug log middleware (log method + origin)
app.use((req, res, next) => {
  console.log(`🌐 Incoming request: [${req.method}] ${req.originalUrl}`);
  console.log("   ↪ Origin:", req.headers.origin || "❌ No origin");
  next();
});

// ✅ Explicit CORS config for React frontend
const allowedOrigins = [
  "http://localhost:5173", // Vite React dev server
  "http://127.0.0.1:5173", // alternate local
  process.env.FRONTEND_URL, // production (from .env)
];

app.use(
  cors({
    origin: function (origin, callback) {
      console.log("🔎 CORS check for origin:", origin);
      if (!origin) {
        console.log("✅ No origin header (mobile app/Postman) → allowed");
        return callback(null, true);
      }
      if (allowedOrigins.includes(origin)) {
        console.log("✅ Allowed origin:", origin);
        return callback(null, true);
      } else {
        console.warn("❌ Blocked by CORS:", origin);
        return callback(new Error("Not allowed by CORS: " + origin));
      }
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

// ✅ Apply security middleware (helmet, rate limit, csrf, etc.)
applySecurity(app);

app.use(express.json());

// ✅ Fix favicon.ico 404
app.get("/favicon.ico", (req, res) => res.status(204).end());

// test route to check server + CSRF token
app.get("/api/test", (req, res) =>
  res.json({ ok: true, time: new Date().toISOString() })
);

// convenience CSRF token route
app.get("/api/csrf-token", (req, res) => {
  try {
    return res.json({ csrfToken: req.csrfToken() });
  } catch (e) {
    return res.status(500).json({
      error: "No CSRF token available (maybe csurf not active on this route)",
    });
  }
});

// TEMP - echo route for CSRF/XSS/NoSQL tests
app.post("/api/echo", (req, res) => {
  res.json({
    body: req.body,
    query: req.query,
    params: req.params,
    headers: req.headers,
  });
});

// ✅ Routes
app.use("/api/auth", authRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/withdrawals", withdrawalRoutes);
app.use("/api/mpesa", mpesaRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/communication", communicationRoutes);
app.use("/twilio", twilioRoutes);
app.use("/webhooks", webhookRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/billpay", billPayRoutes);
app.use("/trap", honeypotRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () =>
  console.log(`🚀 Server running on port ${PORT}`)
);
