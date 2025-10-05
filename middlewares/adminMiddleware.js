// middlewares/adminMiddleware.js
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

/**
 * Admin-only access middleware (Trust but verify)
 * - If req.user.isAdmin === true (from JWT), allow.
 * - Otherwise, verify against DB using req.user.id.
 * - Handles missing/invalid tokens gracefully.
 */
module.exports = async (req, res, next) => {
  try {
    // Fast path: token already indicates admin
    if (req.user?.isAdmin === true) return next();

    // Must have a decoded user from authMiddleware
    if (!req.user?.id) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Verify against database (authoritative)
    const dbUser = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { isAdmin: true },
    });

    if (dbUser?.isAdmin) {
      // Cache for downstream handlers
      req.user.isAdmin = true;
      return next();
    }

    return res.status(403).json({ message: "Admin access only" });
  } catch (err) {
    console.error("adminMiddleware error:", err);
    return res.status(403).json({ message: "Admin access only" });
  }
};
