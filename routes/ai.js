const express = require("express"); 
const router = express.Router();
const axios = require("axios");
const { PrismaClient } = require("@prisma/client");

const { sendEmail } = require("../services/emailService");
const { sendSMS } = require("../services/communicationService");  // ✅ updated

const prisma = new PrismaClient();

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const HUMAN_EMAIL = 'edmoundra39@gmail.com'; // your email
const HUMAN_PHONE = '+254743045387'; // your phone for SMS alerts

// Keywords for escalation
const ESCALATION_KEYWORDS = [
  "i'm not sure",
  "i don't know",
  "i can't handle",
  "please contact support",
  "unable to process",
  "cannot assist",
  "error"
];

const USER_COMPLEX_KEYWORDS = [
  "transfer",
  "withdrawal",
  "lost",
  "fraud",
  "complaint",
  "error",
  "problem",
  "failed"
];

// Check if escalation is needed
const needsEscalation = (aiReply, userMessage) => {
  const replyCheck = ESCALATION_KEYWORDS.some(kw => aiReply.toLowerCase().includes(kw));
  const messageCheck = USER_COMPLEX_KEYWORDS.some(kw => userMessage.toLowerCase().includes(kw));
  return replyCheck || messageCheck;
};

// 🧠 Ask AI endpoint
router.post("/ask", async (req, res) => {
  try {
    const { prompt, userName } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    // 1️⃣ Send message to OpenRoute AI
    const response = await axios.post(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        model: "openai/gpt-3.5-turbo",
        messages: [
          { role: "system", content: "You are a helpful assistant." },
          { role: "user", content: prompt },
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    const reply = response.data.choices[0].message.content;

    // 2️⃣ Smarter escalation
    const escalate = needsEscalation(reply, prompt);

    if (escalate) {
      const alertMessage = `🚨 Escalation from ${userName || 'User'}:\n"${prompt}"\nAI Response: "${reply}"`;

      // 3️⃣ Send Email
      await sendEmail(HUMAN_EMAIL, 'GlobaConvert AI Escalation', alertMessage);

      // 4️⃣ Send SMS
      await sendSMS(HUMAN_PHONE, alertMessage);
    }

    // 5️⃣ Log interaction in database
    await prisma.aiLog.create({
      data: {
        userName,
        userMessage: prompt,
        aiReply: reply,
        escalated: escalate,
      },
    });

    // 6️⃣ Return AI response
    res.json({ reply, escalated: escalate });

  } catch (error) {
    console.error("❌ AI request failed:", error.response?.data || error.message);
    res.status(500).json({ error: "AI service error" });
  }
});

module.exports = router;
