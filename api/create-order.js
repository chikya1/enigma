'use strict';
const crypto = require('crypto');
const { ID, MAX_CHARS, json, readBody, supa, supaReady, rzp, rzpReady, getSettings } = require('./_lib');

// Step 1 of paying: the browser asks for a payment order. The price is decided HERE, not by the browser.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  if (!rzpReady()) return json(res, 503, { error: 'payments_not_enabled' });

  const b = readBody(req);
  const chars = Number(b.chars);
  if (!ID.test(String(b.vid || '')) || !ID.test(String(b.sid || '')) || !Number.isInteger(chars) || chars < 1 || chars > MAX_CHARS) {
    return json(res, 400, { error: 'bad_request' });
  }

  const st = await getSettings();
  if (!st.enabled) return json(res, 409, { error: 'payments_off' });   // owner switched payments off
  const amount = st.price_paise;
  try {
    const order = await rzp('orders', {
      method: 'POST',
      body: {
        amount,
        currency: 'INR',
        receipt: 'enq_' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex'),
        notes: { vid: b.vid, sid: b.sid },
      },
    });
    if (supaReady()) {
      try {
        await supa('enigma_payments?on_conflict=order_id', {
          method: 'POST',
          prefer: 'resolution=ignore-duplicates,return=minimal',
          body: { order_id: order.id, visitor_id: b.vid, session_id: b.sid, amount: order.amount, currency: order.currency, status: 'created' },
        });
      } catch (e) { console.error('order record failed', e.message); }   // never block the payment on analytics
    }
    return json(res, 200, { orderId: order.id, amount: order.amount, currency: order.currency });
  } catch (e) {
    console.error('create-order failed', e.message);
    return json(res, 502, { error: 'order_failed' });
  }
};
