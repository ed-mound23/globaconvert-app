// services/communicationService.js
const twilio = require('twilio');
const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

// ✅ Send SMS
const sendSMS = async (to, message) => {
  try {
    const sms = await client.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER,
      to,
    });
    console.log('SMS sent:', sms.sid);
    return sms;
  } catch (error) {
    console.error('Error sending SMS:', error);
    throw error;
  }
};

// ✅ Make outgoing call
const makeCall = async (to, message) => {
  try {
    const call = await client.calls.create({
      from: process.env.TWILIO_PHONE_NUMBER,
      to,
      twiml: `<Response><Say>${message}</Say></Response>`,
    });
    console.log('Call initiated:', call.sid);
    return call;
  } catch (error) {
    console.error('Error making call:', error);
    throw error;
  }
};

module.exports = { sendSMS, makeCall };
