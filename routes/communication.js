// routes/communication.js
const express = require('express');
const router = express.Router();
const { sendSMS, makeCall } = require('../services/communicationService');

// ✅ Send SMS
router.post('/sms', async (req, res) => {
  const { to, message } = req.body;
  try {
    const result = await sendSMS(to, message);
    res.json({ success: true, sid: result.sid });
  } catch (error) {
    res.status(500).json({ error: 'Failed to send SMS' });
  }
});

// ✅ Make Call
router.post('/call', async (req, res) => {
  const { to, message } = req.body;
  try {
    const result = await makeCall(to, message);
    res.json({ success: true, sid: result.sid });
  } catch (error) {
    res.status(500).json({ error: 'Failed to make call' });
  }
});

module.exports = router;
