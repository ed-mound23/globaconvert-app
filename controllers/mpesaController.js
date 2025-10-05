const axios = require("axios");
const moment = require("moment");
require("dotenv").config();

const {
  DARAJA_CONSUMER_KEY,
  DARAJA_CONSUMER_SECRET,
  DARAJA_SHORTCODE,
  DARAJA_PASSKEY,
  DARAJA_CALLBACK_URL,
} = process.env;

// ✅ Step 1: Get access token
const getAccessToken = async () => {
  const url = "https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials";
  const auth = Buffer.from(`${DARAJA_CONSUMER_KEY}:${DARAJA_CONSUMER_SECRET}`).toString("base64");

  try {
    const response = await axios.get(url, {
      headers: {
        Authorization: `Basic ${auth}`,
      },
    });

    return response.data.access_token;
  } catch (error) {
    console.error("Error getting access token", error.response?.data || error.message);
    throw new Error("Failed to get access token");
  }
};

// ✅ Step 2: Initiate STK Push
exports.initiateStkPush = async (req, res) => {
  try {
    const { phone, amount } = req.body;

    if (!phone || !amount) {
      return res.status(400).json({ error: "Phone number and amount are required" });
    }

    const accessToken = await getAccessToken();
    const timestamp = moment().format("YYYYMMDDHHmmss");
    const password = Buffer.from(`${DARAJA_SHORTCODE}${DARAJA_PASSKEY}${timestamp}`).toString("base64");

    const stkPushPayload = {
      BusinessShortCode: DARAJA_SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      TransactionType: "CustomerPayBillOnline",
      Amount: amount,
      PartyA: phone, // phone number of customer
      PartyB: DARAJA_SHORTCODE,
      PhoneNumber: phone,
      CallBackURL: DARAJA_CALLBACK_URL,
      AccountReference: "GlobaConvert",
      TransactionDesc: "Wallet Top-up",
    };

    const stkUrl = "https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest";

    const response = await axios.post(stkUrl, stkPushPayload, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    return res.status(200).json({
      message: "STK Push initiated",
      data: response.data,
    });
  } catch (error) {
    console.error("Error initiating STK Push:", error.response?.data || error.message);
    return res.status(500).json({ error: "Failed to initiate STK Push" });
  }
};

// ✅ Optional: Export getAccessToken if you need to reuse it elsewhere
exports.getAccessToken = getAccessToken;
