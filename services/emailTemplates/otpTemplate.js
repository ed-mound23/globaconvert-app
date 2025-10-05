module.exports = (name, otpCode) => `
  <h2>Your One-Time Password (OTP) 🔐</h2>
  <p>Hi ${name},</p>
  <p>Your verification code is:</p>
  <h1 style="text-align:center; letter-spacing:5px; color:#007BFF;">${otpCode}</h1>
  <p>This code will expire in 10 minutes. Do not share it with anyone!</p>
`;
