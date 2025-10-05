// backend/middlewares/authMiddleware.js
const jwt = require("jsonwebtoken");

console.log("🔑 JWT_SECRET in middleware:", process.env.JWT_SECRET);

const authMiddleware = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    // ✅ Check if header exists
    if (!authHeader) {
      return res.status(401).json({ message: "Authorization header missing" });
    }

    // ✅ Ensure it starts with Bearer
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Invalid authorization format" });
    }

    // ✅ Extract token
    const token = authHeader.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "Token missing" });
    }

    // ✅ Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Attach decoded data (id, email, etc.)
    req.user = decoded;

    next();
  } catch (err) {
    console.error("❌ Auth error:", err.message);

    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Token has expired, please log in again" });
    }
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token format" });
    }
    if (err.name === "NotBeforeError") {
      return res.status(401).json({ message: "Token not active yet" });
    }

    return res.status(401).json({ message: "Authentication failed" });
  }
};

module.exports = authMiddleware;
