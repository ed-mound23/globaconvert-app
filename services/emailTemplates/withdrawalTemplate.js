module.exports = (name, amount, currency) => `
  <h2>Withdrawal Request Submitted</h2>
  <p>Hi ${name},</p>
  <p>Your withdrawal of <b>${amount} ${currency}</b> has been submitted successfully.</p>
  <p>You’ll be notified once it is approved ✅</p>
`;
