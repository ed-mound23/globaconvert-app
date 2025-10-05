const fs = require("fs");
const path = require("path");

const logFile = path.join(__dirname, "../logs/honeypot.log");

// ✅ Log suspicious activity
function logIntrusion(details) {
  const entry = `[${new Date().toISOString()}] ${JSON.stringify(details)}\n`;
  fs.appendFileSync(logFile, entry, "utf8");
}

// ✅ Middleware to flag honeypot access
function honeypotMiddleware(req, res, next) {
  const intrusion = {
    ip: req.ip,
    method: req.method,
    url: req.originalUrl,
    headers: req.headers,
    body: req.body,
  };

  logIntrusion(intrusion);

  // Pretend it exists but never give useful data
  return res.status(403).json({
    message: "Access Denied. This incident has been logged.",
  });
}

module.exports = honeypotMiddleware;
