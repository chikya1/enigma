'use strict';
const { env, json, rzpReady, pricePaise } = require('./_lib');

// The page asks this on load: is payment switched on, and what does it cost?
// Only the PUBLIC key id is ever returned — never the secret.
module.exports = async (req, res) => {
  if (!rzpReady()) return json(res, 200, { enabled: false });
  const keyId = env('RAZORPAY_KEY_ID');
  return json(res, 200, {
    enabled: true,
    keyId,
    amount: pricePaise(),
    currency: 'INR',
    testMode: keyId.indexOf('rzp_test_') === 0,
  });
};
