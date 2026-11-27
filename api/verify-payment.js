'use strict';
const crypto = require('crypto');
const { env, ID, json, readBody, safeEqual, supa, supaReady, rzp, rzpReady } = require('./_lib');

// Step 2: after Razorpay says "paid", the browser sends proof here. We check the proof is genuine
// (signature) AND ask Razorpay directly that the money was really captured. Only then do we say OK.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  if (!rzpReady()) return json(res, 503, { error: 'payments_not_enabled' });

  const b = readBody(req);
  const orderId = String(b.orderId || ''), paymentId = String(b.paymentId || ''), signature = String(b.signature || '');
  if (!/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^[a-f0-9]{64}$/.test(signature)) {
    return json(res, 400, { ok: false, error: 'bad_request' });
  }

  const expected = crypto.createHmac('sha256', env('RAZORPAY_KEY_SECRET')).update(orderId + '|' + paymentId).digest('hex');
  if (!safeEqual(expected, signature)) return json(res, 400, { ok: false, error: 'bad_signature' });

  let payment;
  try {
    payment = await rzp('payments/' + paymentId);
    if (payment.order_id !== orderId) return json(res, 400, { ok: false, error: 'order_mismatch' });
    if (payment.status === 'authorized') {            // some accounts only "authorize" — capture it so it isn't auto-refunded
      payment = await rzp('payments/' + paymentId + '/capture', { method: 'POST', body: { amount: payment.amount, currency: payment.currency } });
    }
    if (payment.status !== 'captured') return json(res, 402, { ok: false, error: 'not_captured', status: payment.status });
  } catch (e) {
    console.error('verify failed', e.message);
    return json(res, 502, { ok: false, error: 'verify_failed' });
  }

  let recorded = false;
  if (supaReady()) {
    try {
      const rows = await supa('enigma_payments?select=status&order_id=eq.' + orderId);
      if (rows && rows[0] && rows[0].status === 'paid') {
        recorded = true;                               // already counted — don't count twice
      } else {
        const row = {
          order_id: orderId, payment_id: paymentId, amount: payment.amount, currency: payment.currency || 'INR',
          status: 'paid', method: payment.method || null, paid_at: new Date().toISOString(),
        };
        if (ID.test(String(b.vid || ''))) row.visitor_id = b.vid;
        if (ID.test(String(b.sid || ''))) row.session_id = b.sid;
        await supa('enigma_payments?on_conflict=order_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: row });
        recorded = true;
      }
    } catch (e) { console.error('payment record failed', e.message); }   // the customer paid — never fail them over analytics
  }
  return json(res, 200, { ok: true, recorded });
};
