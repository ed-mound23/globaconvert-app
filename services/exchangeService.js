const axios = require("axios");

const BASE_URL = "https://api.currencyfreaks.com";

const getExchangeRate = async (base, target) => {
  const apiKey = process.env.CURRENCYFREAKS_API_KEY;

  try {
    const symbols = [base, target].join(",");

    const response = await axios.get(`${BASE_URL}/latest`, {
      params: {
        apikey: apiKey,
        symbols: symbols // always fetch both currencies
      }
    });

    const rates = response.data.rates;

    if (!rates[base] || !rates[target]) {
      throw new Error(`One or both currencies (${base}, ${target}) are not supported`);
    }

    // All rates are relative to USD, so:
    // baseRate = 1 USD in base currency
    // targetRate = 1 USD in target currency
    const usdToBase = parseFloat(rates[base]);
    const usdToTarget = parseFloat(rates[target]);

    if (!usdToBase || !usdToTarget || isNaN(usdToBase) || isNaN(usdToTarget)) {
      throw new Error("Invalid rates received");
    }

    // base → USD → target => rate = (usdToTarget / usdToBase)
    const rate = usdToTarget / usdToBase;

    return rate;
  } catch (error) {
    console.error("CurrencyFreaks Error:", error.response?.data || error.message);
    throw new Error("Failed to fetch live exchange rate");
  }
};

module.exports = { getExchangeRate };
