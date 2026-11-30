'use strict';
const { env, json, rzpReady, getSettings } = require('./_lib');

// The page asks this on load: is payment switched on, and what does it cost?
// Only the PUBLIC key id is ever returned — never the secret.
module.exports = async (req, res) => {
  if (!rzpReady()) return json(res, 200, { enabled: false });
  const st = await getSettings();
  if (!st.enabled) return json(res, 200, { enabled: false, paused: true });   // owner switched payments off: encryption is free
  const keyId = env('RAZORPAY_KEY_ID');
  return json(res, 200, {
    enabled: true,
    keyId,
    amount: st.price_paise,
    currency: 'INR',
    testMode: keyId.indexOf('rzp_test_') === 0,
  });
};
