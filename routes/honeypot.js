const express = require("express");
const honeypotMiddleware = require("../middlewares/honeypot");

const router = express.Router();

// 🚨 Fake routes (attackers will probe these)
router.use("/admin", honeypotMiddleware);
router.use("/phpmyadmin", honeypotMiddleware);
router.use("/backup", honeypotMiddleware);
router.use("/config", honeypotMiddleware);
router.use("/wp-admin", honeypotMiddleware);

module.exports = router;
