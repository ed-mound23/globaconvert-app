const express = require("express");
const router = express.Router();
const twilio = require("twilio");

// 📨 Incoming SMS Webhook
router.post("/sms", (req, res) => {
  const twiml = new twilio.twiml.MessagingResponse();
  twiml.message("Thanks for messaging GlobaConvert! 🚀 We received your text.");
  res.type("text/xml");
  res.send(twiml.toString());
});

// 📞 Incoming Call Webhook
router.post("/voice", (req, res) => {
  const twiml = new twilio.twiml.VoiceResponse();
  twiml.say("Hello! This is GlobaConvert test call. Thank you for calling.", { voice: "alice" });
  res.type("text/xml");
  res.send(twiml.toString());
});

module.exports = router;
