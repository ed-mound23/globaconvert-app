module.exports = (receiverName, senderName, amount, currency) => `
  <h2>Money Received 🎉</h2>
  <p>Hi ${receiverName},</p>
  <p>You have received <b>${amount} ${currency}</b> from <b>${senderName}</b>.</p>
  <p>The funds are now available in your GlobaConvert wallet 💰</p>
`;
