const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
const csurf = require("csurf");
const hpp = require("hpp");
const compression = require("compression");
const morgan = require("morgan");
const winston = require("winston");
const path = require("path");
const sanitizeHtml = require("sanitize-html");
const cors = require("cors");

// ------------------------
// Debug helper
// ------------------------
function debugLog(...args) {
  if (process.env.DEBUG_SECURITY === "true") {
    console.debug(...args);
  }
}

// ------------------------
// Safe helper: strip mongo operators
// ------------------------
function stripMongoOperators(obj) {
  if (!obj || typeof obj !== "object") return;

  if (Array.isArray(obj)) {
    obj.forEach((item) => stripMongoOperators(item));
    return;
  }

  for (const key of Object.keys(obj)) {
    try {
      if (key.startsWith("$") || key.includes(".")) {
        delete obj[key]; // remove risky key
        continue;
      }
      stripMongoOperators(obj[key]);
    } catch (e) {
      debugLog("stripMongoOperators error for key:", key, e && e.message);
    }
  }
}

// ✅ Custom sanitizer middleware
function sanitizeInputs(req, res, next) {
  debugLog("sanitizeInputs:", req.method, req.originalUrl);

  try {
    // ---- BODY ----
    if (req.body && typeof req.body === "object") {
      stripMongoOperators(req.body);
      for (const key in req.body) {
        if (typeof req.body[key] === "string") {
          req.body[key] = sanitizeHtml(req.body[key], {
            allowedTags: [],
            allowedAttributes: {},
          });
        }
      }
    }

    // ---- QUERY ----
    if (req.query && typeof req.query === "object") {
      const cleanQuery = { ...req.query };
      stripMongoOperators(cleanQuery);
      for (const key in cleanQuery) {
        if (typeof cleanQuery[key] === "string") {
          cleanQuery[key] = sanitizeHtml(cleanQuery[key], {
            allowedTags: [],
            allowedAttributes: {},
          });
        }
      }
      req.query = cleanQuery;
    }

    // ---- PARAMS ----
    if (req.params && typeof req.params === "object") {
      const cleanParams = { ...req.params };
      stripMongoOperators(cleanParams);
      for (const key in cleanParams) {
        if (typeof cleanParams[key] === "string") {
          cleanParams[key] = sanitizeHtml(cleanParams[key], {
            allowedTags: [],
            allowedAttributes: {},
          });
        }
      }
      req.params = cleanParams;
    }
  } catch (e) {
    debugLog("sanitizeInputs error:", e && e.message);
    return next(e);
  }

  next();
}

function applySecurity(app) {
  // ------------------------
  // Winston logging
  // ------------------------
  const logDir = path.join(__dirname, "../logs");
  const logger = winston.createLogger({
    level: "info",
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.json()
    ),
    transports: [
      new winston.transports.File({
        filename: path.join(logDir, "error.log"),
        level: "error",
      }),
      new winston.transports.File({
        filename: path.join(logDir, "combined.log"),
      }),
    ],
  });
  if (process.env.NODE_ENV !== "production") {
    logger.add(new winston.transports.Console({ format: winston.format.simple() }));
  }
  global.securityLogger = winston.createLogger({
    level: "warn",
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.json()
    ),
    transports: [
      new winston.transports.File({
        filename: path.join(logDir, "security.log"),
      }),
    ],
  });

  // ------------------------
  // ✅ CORS
  // ------------------------
  const corsOptions =
    process.env.NODE_ENV === "production"
      ? {
          origin: ["https://globaconvert.com", "https://admin.globaconvert.com"],
          credentials: true,
        }
      : {
          origin: ["http://localhost:5173"], // ✅ match frontend dev server
          credentials: true,
        };

  app.use(cors(corsOptions));

  // ------------------------
  // Helmet + CSP
  // ------------------------
  app.use(helmet());
  app.use(helmet.crossOriginResourcePolicy({ policy: "cross-origin" }));
  app.use(
    helmet.contentSecurityPolicy({
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "https://apis.google.com"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: [
          "'self'",
          "https://api.exchangerate-api.com",
          "http://localhost:5000",
        ],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        objectSrc: ["'none'"],
        scriptSrcAttr: ["'none'"],
        upgradeInsecureRequests: [],
      },
    })
  );

  // ------------------------
  // Rate limiter
  // ------------------------
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: "⚠️ Too many requests from this IP, please try again later.",
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next, options) => {
      global.securityLogger &&
        global.securityLogger.warn(`Rate limit exceeded by IP: ${req.ip}`);
      res.status(options.statusCode).json({ error: options.message });
    },
  });
  app.use(limiter);

  // ------------------------
  // Debug logger
  // ------------------------
  app.use((req, res, next) => {
    debugLog("[REQ]", req.method, req.originalUrl, "ip:", req.ip);
    next();
  });

  // ------------------------
  // Sanitizers + hpp
  // ------------------------
  app.use(sanitizeInputs);
  app.use(hpp());

  // ------------------------
  // Cookies + CSRF
  // ------------------------
  app.use(cookieParser());

  const csurfMw = csurf({
    cookie: {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
    },
  });

  // ✅ Bypass CSRF temporarily for auth/public routes
  app.use((req, res, next) => {
    const bypassPaths = [
      "/api/auth/register",
      "/api/auth/login",
      "/api/auth/forgot-password",
      "/api/auth/reset-password",
    ];

    if (bypassPaths.includes(req.path)) {
      debugLog("🚨 Bypassing CSRF for:", req.path);
      return next();
    }

    return csurfMw(req, res, next);
  });

  // ✅ CSRF token endpoint
  app.get("/api/csrf-token", csurfMw, (req, res) => {
    res.json({ csrfToken: req.csrfToken() });
  });

  // ------------------------
  // Compression + morgan
  // ------------------------
  app.use(compression());
  if (process.env.NODE_ENV === "development") {
    app.use(morgan("dev"));
  }

  // ------------------------
  // Central error handler
  // ------------------------
  app.use((err, req, res, next) => {
    const meta = {
      ip: req.ip,
      url: req.originalUrl,
      method: req.method,
      name: err && err.name,
      message: err && err.message,
      stack:
        err && (process.env.NODE_ENV !== "production" ? err.stack : undefined),
    };

    logger.error("Unhandled error", meta);
    global.securityLogger && global.securityLogger.error("Unhandled error", meta);

    if (err && (err.code === "EBADCSRFTOKEN" || err.name === "EBADCSRFTOKEN")) {
      return res.status(403).json({ error: "Invalid CSRF token" });
    }

    if (process.env.NODE_ENV !== "production") {
      return res
        .status(500)
        .json({ error: err.message || "Something went wrong", stack: err.stack });
    }
    return res.status(500).json({ error: "Something went wrong!" });
  });
}

function logFailedLogin(req, userEmail) {
  if (global.securityLogger) {
    global.securityLogger.warn("Failed login attempt", {
      ip: req.ip,
      email: userEmail,
      userAgent: req.headers["user-agent"],
      time: new Date().toISOString(),
    });
  }
}

function logSuspiciousActivity(req, reason) {
  if (global.securityLogger) {
    global.securityLogger.warn("Suspicious activity detected", {
      ip: req.ip,
      reason,
      headers: req.headers,
      url: req.originalUrl,
      time: new Date().toISOString(),
    });
  }
}

module.exports = {
  applySecurity,
  logFailedLogin,
  logSuspiciousActivity,
};
