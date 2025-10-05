const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const { sendEmail } = require("../services/emailService");
const { welcomeTemplate } = require("../services/emailTemplates/welcomeTemplate");
const argon2 = require("argon2");
const Joi = require("joi");

// -------------------- Helper: Normalize & Validate Phone --------------------
function normalizePhone(phone) {
  if (!phone) return null;
  let normalized = phone.replace(/[^\d+]/g, "");
  if (normalized.startsWith("0")) {
    normalized = "+254" + normalized.slice(1);
  } else if (!normalized.startsWith("+")) {
    normalized = "+" + normalized;
  }
  const e164Regex = /^\+[1-9]\d{6,14}$/;
  return e164Regex.test(normalized) ? normalized : null;
}

// -------------------- Joi Schemas --------------------
const registerSchema = Joi.object({
  name: Joi.string().min(2).max(50).required(),
  email: Joi.string().email().required(),
  password: Joi.string()
    .min(8)
    .max(128)
    .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/)
    .required()
    .messages({
      "string.pattern.base":
        "Password must include uppercase, lowercase, number, and special character.",
    }),
  country: Joi.string().required(),
  walletPin: Joi.string().length(4).pattern(/^[0-9]+$/).required(),
  phone: Joi.string().required(),
  isAdmin: Joi.boolean().optional(),
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
});

const changePasswordSchema = Joi.object({
  oldPassword: Joi.string().required(),
  newPassword: Joi.string()
    .min(8)
    .max(128)
    .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/)
    .required(),
});

// -------------------- Register --------------------
const register = async (req, res) => {
  try {
    const { error } = registerSchema.validate(req.body);
    if (error) return res.status(400).json({ message: error.details[0].message });

    const { name, email, password, country, isAdmin, walletPin, phone } = req.body;

    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({ message: "Invalid phone number format" });
    }

    // Check duplicates
    if (await prisma.user.findUnique({ where: { email } })) {
      return res.status(400).json({ message: "Email already registered" });
    }
    if (await prisma.user.findUnique({ where: { phone: normalizedPhone } })) {
      return res
        .status(400)
        .json({ message: `Phone number ${normalizedPhone} already registered` });
    }

    // ✅ Securely hash password & PIN
    const hashedPassword = await argon2.hash(password);
    const hashedPin = await argon2.hash(String(walletPin));

    // Generate verification token
    const verificationToken = crypto.randomBytes(32).toString("hex");
    const verificationTokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

    // Create user & wallet
    const user = await prisma.user.create({
      data: {
        name,
        email,
        phone: normalizedPhone,
        country,
        password: hashedPassword,
        walletPin: hashedPin,
        isAdmin: !!isAdmin,
        verified: false,
        verificationToken,
        verificationTokenExpiry,
        wallet: {
          create: { currency: country.toUpperCase(), balance: 0 },
        },
      },
      include: { wallet: true },
    });

    // Send verification email
    const verifyUrl = `${process.env.FRONTEND_URL}/verify-email?token=${verificationToken}&email=${email}`;
    await sendEmail(
      email,
      "Verify your GlobaConvert account",
      "",
      `<p>Hi ${name},</p>
       <p>Welcome to GlobaConvert 🎉</p>
       <p>Please verify your email by clicking below:</p>
       <a href="${verifyUrl}">${verifyUrl}</a>
       <p>This link will expire in 24 hours.</p>`
    );

    res.status(201).json({
      message: "User created. Please check your email to verify your account.",
    });
  } catch (err) {
    console.error("Registration error:", err);
    res.status(500).json({ message: "Error registering user" });
  }
};

// -------------------- Resend Verification --------------------
const resendVerification = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: "Email is required" });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.verified) {
      return res.status(400).json({ message: "Email already verified" });
    }

    // Generate new token & expiry
    const verificationToken = crypto.randomBytes(32).toString("hex");
    const verificationTokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

    await prisma.user.update({
      where: { id: user.id },
      data: { emailToken, emailTokenExpiry },
    });

    const verifyUrl = `${process.env.FRONTEND_URL}/verify-email?token=${verificationToken}&email=${email}`;

    await sendEmail(
      email,
      "Resend: Verify your GlobaConvert account",
      "",
      `<p>Hi ${user.name},</p>
       <p>You requested a new verification email.</p>
       <p>Please verify by clicking below:</p>
       <a href="${verifyUrl}">${verifyUrl}</a>
       <p>This link will expire in 24 hours.</p>`
    );

    res.json({ message: "Verification email resent. Please check your inbox." });
  } catch (err) {
    console.error("Resend verification error:", err);
    res.status(500).json({ message: "Error resending verification email" });
  }
};

// -------------------- Verify Email --------------------
const verifyEmail = async (req, res) => {
  try {
    const { token, email } = req.query;
    if (!token || !email) return res.status(400).json({ message: "Invalid verification request" });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.verified) {
      return res.status(400).json({ message: "Invalid or already verified" });
    }

    if (user.verificationToken !== token || user.verificationTokenExpiry < new Date()) {
      return res.status(400).json({ message: "Token invalid or expired" });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { verified: true, verificationToken: null, verificationTokenExpiry: null },
    });

    res.json({ message: "Email verified successfully. You can now log in." });
  } catch (err) {
    console.error("Email verification error:", err);
    res.status(500).json({ message: "Error verifying email" });
  }
};

// -------------------- Login --------------------
const login = async (req, res) => {
  try {
    const { error } = loginSchema.validate(req.body);
    if (error) return res.status(400).json({ message: error.details[0].message });

    const { email, password } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ message: "User not found" });

    if (!user.verified) {
      return res.status(403).json({ message: "Please verify your email before logging in" });
    }

    const isMatch = await argon2.verify(user.password, password);
    if (!isMatch) return res.status(401).json({ message: "Invalid credentials" });

    const token = jwt.sign(
      { id: user.id, email: user.email, isAdmin: user.isAdmin },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    const { password: _p, walletPin: _pin, resetToken, resetTokenExpiry, verificationToken, verificationTokenExpiry, ...safeUser } =
      user;
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ message: "Login error" });
  }
};

// -------------------- Update Profile --------------------
const updateUserProfile = async (req, res) => {
  try {
    const { phone, email, walletPin } = req.body;
    if (!phone || !email || !walletPin) {
      return res.status(400).json({ message: "Phone, email, and wallet PIN required" });
    }

    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({ message: "Invalid phone number format" });
    }

    if (
      await prisma.user.findFirst({ where: { phone: normalizedPhone, NOT: { id: req.user.id } } })
    ) {
      return res.status(400).json({ message: "Phone already registered" });
    }
    if (await prisma.user.findFirst({ where: { email, NOT: { id: req.user.id } } })) {
      return res.status(400).json({ message: "Email already registered" });
    }

    const hashedPin = await argon2.hash(String(walletPin));

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: { phone: normalizedPhone, email, walletPin: hashedPin },
    });

    const { password: _p, walletPin: _pin, resetToken, resetTokenExpiry, ...safeUser } =
      updatedUser;
    res.json({ message: "Profile updated", user: safeUser });
  } catch (error) {
    console.error("Profile update error:", error);
    res.status(500).json({ message: "Error updating profile" });
  }
};

// -------------------- Password Reset --------------------
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT,
  secure: process.env.SMTP_SECURE === "true",
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

const requestPasswordReset = async (req, res) => {
  try {
    const { email } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ error: "User not found" });

    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenExpiry = new Date(Date.now() + 15 * 60 * 1000);

    await prisma.user.update({
      where: { email },
      data: { resetToken, resetTokenExpiry },
    });

    const resetLink = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;
    await transporter.sendMail({
      from: `"GlobaConvert" <${process.env.SMTP_USER}>`,
      to: email,
      subject: "Password Reset Request",
      html: `<p>You requested a password reset.</p><p><a href="${resetLink}">Click here</a> to reset it. This link expires in 15 minutes.</p>`,
    });

    return res.json({ message: "Password reset link sent" });
  } catch (error) {
    console.error("Password reset request error:", error);
    res.status(500).json({ error: "Something went wrong" });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    const user = await prisma.user.findFirst({
      where: { resetToken: token, resetTokenExpiry: { gt: new Date() } },
    });

    if (!user) return res.status(400).json({ error: "Invalid or expired token" });

    const hashedPassword = await argon2.hash(newPassword);

    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword, resetToken: null, resetTokenExpiry: null },
    });

    return res.json({ message: "Password reset successful" });
  } catch (error) {
    console.error("Password reset error:", error);
    res.status(500).json({ error: "Something went wrong" });
  }
};

// -------------------- Change Password --------------------
const changePassword = async (req, res) => {
  try {
    const { error } = changePasswordSchema.validate(req.body);
    if (error) return res.status(400).json({ message: error.details[0].message });

    const { oldPassword, newPassword } = req.body;
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(404).json({ message: "User not found" });

    const isMatch = await argon2.verify(user.password, oldPassword);
    if (!isMatch) return res.status(401).json({ message: "Old password is incorrect" });

    const hashedNew = await argon2.hash(newPassword);
    await prisma.user.update({ where: { id: user.id }, data: { password: hashedNew } });

    return res.json({ message: "Password changed successfully" });
  } catch (err) {
    console.error("Change password error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// -------------------- Exports --------------------
module.exports = {
  register,
  verifyEmail,
  login,
  updateUserProfile,
  requestPasswordReset,
  resetPassword,
  changePassword,
  resendVerification,
};
