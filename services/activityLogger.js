const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * Log an activity in the system
 * @param {Object} options
 * @param {string} options.userId              - ID of the user performing the action
 * @param {string} options.action              - Description of the action (e.g., "Requested withdrawal")
 * @param {string} [options.status="PENDING"]  - Status required by schema (e.g., "PENDING" | "SUCCESS" | "FAILED")
 * @param {number} [options.amount]            - Optional numeric amount for the action
 * @param {object|string} [options.metadata]   - Extra info; string or object. Saved to `meta` JSON column
 */
const logActivity = async ({
  userId,
  action,
  status = 'PENDING',
  amount = null,
  metadata = '',
}) => {
  try {
    // Ensure meta is JSON-serializable
    const meta =
      typeof metadata === 'string'
        ? { details: metadata }
        : metadata && typeof metadata === 'object'
        ? metadata
        : {};

    await prisma.activityLog.create({
      data: {
        userId,
        action,
        status,    // REQUIRED by your schema
        amount: amount !== undefined ? Number(amount) : null,
        meta,      // JSON field in schema
      },
    });
  } catch (err) {
    console.error('Error logging activity:', err);
  }
};

module.exports = logActivity;
