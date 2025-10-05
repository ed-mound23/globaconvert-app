const express = require("express");
const router = express.Router();
const MessagingResponse = require("twilio").twiml.MessagingResponse;
const VoiceResponse = require("twilio").twiml.VoiceResponse;

// ✅ Handle incoming SMS
router.post("/sms", (req, res) => {
  const twiml = new MessagingResponse();
  // You can auto-reply here
  twiml.message("Thanks for messaging GlobaConvert! We’ll get back to you soon.");

  res.type("text/xml");
  res.send(twiml.toString());
});

// ✅ Handle incoming Calls
router.post("/voice", (req, res) => {
  const twiml = new VoiceResponse();
  // Example: Say something then hang up
  twiml.say("Hello! You’ve reached GlobaConvert support. Please wait while we connect you.");
  // Or forward call to your Safaricom line:
  twiml.dial("+254743045387");

  res.type("text/xml");
  res.send(twiml.toString());
});

module.exports = router;
