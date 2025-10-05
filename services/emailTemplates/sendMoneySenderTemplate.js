module.exports = (senderName, receiverName, amount, currency) => `
  <h2>Money Sent 💸</h2>
  <p>Hi ${senderName},</p>
  <p>You have successfully sent <b>${amount} ${currency}</b> to <b>${receiverName}</b>.</p>
  <p>Thank you for using GlobaConvert 🚀</p>
`;
