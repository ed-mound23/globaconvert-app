const nodemailer = require('nodemailer');
const path = require('path');
require('dotenv').config();

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT,
  secure: process.env.SMTP_SECURE === 'true', // convert string to boolean
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

/**
 * Send a branded email
 * @param {string} to - Recipient email
 * @param {string} subject - Email subject
 * @param {string} text - Plain text fallback
 * @param {string} content - HTML content (body inside the template)
 */
const sendEmail = async (to, subject, text, content) => {
  const logoUrl = "https://your-domain.com/public/logo.png"; // ✅ update with your real logo path later

  const htmlTemplate = `
    <div style="font-family: Arial, sans-serif; color: #333; padding: 20px;">
      <div style="text-align: center; margin-bottom: 20px;">
        <img src="${logoUrl}" alt="GlobaConvert Logo" style="max-height: 60px;" />
      </div>
      <div style="background: #f9f9f9; padding: 20px; border-radius: 10px;">
        ${content}
      </div>
      <p style="font-size: 12px; color: #888; margin-top: 20px; text-align: center;">
        © ${new Date().getFullYear()} GlobaConvert. All rights reserved.
      </p>
    </div>
  `;

  try {
    const info = await transporter.sendMail({
      from: `"GlobaConvert AI" <${process.env.SMTP_USER}>`,
      to,
      subject,
      text,
      html: htmlTemplate,
    });
    console.log('✅ Email sent:', info.messageId);
    return info;
  } catch (error) {
    console.error('❌ Error sending email:', error.message);
    throw error;
  }
};

module.exports = { sendEmail };
