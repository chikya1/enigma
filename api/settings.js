'use strict';
const { env, json, readBody, safeEqual, supa, supaReady, getSettings, clearSettingsCache } = require('./_lib');

// Owner-only: read or change "payments on/off" and "price". Needs the admin password.
module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const expected = env('ADMIN_PASSWORD');
  if (!expected || !supaReady()) return json(res, 503, { error: 'not_configured' });
  const given = String(req.headers['x-admin-password'] || '');
  if (!given || !safeEqual(given, expected)) {
    await new Promise((r) => setTimeout(r, 700));
    return json(res, 401, { error: 'unauthorized' });
  }

  if (req.method === 'GET') return json(res, 200, { settings: await getSettings(true) });

  const b = readBody(req);
  const price = Number(b.price_paise);
  if (typeof b.enabled !== 'boolean' || !Number.isInteger(price) || price < 100 || price > 1000000) {
    return json(res, 400, { error: 'bad_request', hint: 'enabled must be true/false; price must be Rs 1 to Rs 10,000' });
  }
  try {
    await supa('enigma_settings?on_conflict=key', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: { key: 'payments', value: { enabled: b.enabled, price_paise: price }, updated_at: new Date().toISOString() },
    });
    clearSettingsCache();
    return json(res, 200, { settings: { enabled: b.enabled, price_paise: price } });
  } catch (e) {
    console.error('settings save failed', e.message);
    return json(res, 502, { error: 'save_failed' });
  }
};
