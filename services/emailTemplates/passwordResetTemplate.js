module.exports = (name, resetLink) => `
  <h2>Password Reset Request 🔑</h2>
  <p>Hi ${name},</p>
  <p>We received a request to reset your GlobaConvert password.</p>
  <p>Click the button below to reset your password:</p>
  <p style="text-align:center; margin:20px;">
    <a href="${resetLink}" style="background:#007BFF; color:#fff; padding:10px 20px; text-decoration:none; border-radius:5px;">Reset Password</a>
  </p>
  <p>If you did not request this, you can safely ignore this email.</p>
`;
