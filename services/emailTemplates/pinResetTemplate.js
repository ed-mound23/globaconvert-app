// backend/services/emailTemplates/pinResetTemplate.js

module.exports = (pin) => {
  return `
    <div style="font-family: Arial, sans-serif; line-height:1.6;">
      <h2 style="color:#2c3e50;">🔑 PIN Reset Request</h2>
      <p>Hello,</p>
      <p>You requested to reset your PIN. Use the code below to continue:</p>
      <h3 style="color:#e67e22; letter-spacing:2px;">${pin}</h3>
      <p>If you did not request this, please ignore this email.</p>
      <br/>
      <p>Best regards,</p>
      <p><strong>GlobaConvert Team</strong></p>
    </div>
  `;
};
