module.exports = (name, amount, currency, status) => {
  let statusMessage =
    status === "approved"
      ? `<p>Good news 🎉 Your withdrawal of <b>${amount} ${currency}</b> has been <b style="color:green;">approved</b> and will reach your account shortly.</p>`
      : `<p>Unfortunately, your withdrawal of <b>${amount} ${currency}</b> was <b style="color:red;">rejected</b>. Please contact support for more info.</p>`;

  return `
    <h2>Withdrawal Update 🔔</h2>
    <p>Hi ${name},</p>
    ${statusMessage}
  `;
};
