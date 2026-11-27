'use strict';
const { env, json, safeEqual, supa, supaReady } = require('./_lib');

// Feeds the private /admin dashboard. Needs the admin password (ADMIN_PASSWORD in Vercel).
module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const expected = env('ADMIN_PASSWORD');
  if (!expected || !supaReady()) return json(res, 503, { error: 'not_configured' });

  const given = String(req.headers['x-admin-password'] || '');
  if (!given || !safeEqual(given, expected)) {
    await new Promise((r) => setTimeout(r, 700));                        // slow down password guessing
    return json(res, 401, { error: 'unauthorized' });
  }

  let range = '7d';
  try { range = new URL(req.url, 'http://x').searchParams.get('range') || '7d'; } catch (e) {}
  if (['today', '7d', '30d', 'all'].indexOf(range) < 0) range = '7d';

  try {
    const stats = await supa('rpc/enigma_stats', { method: 'POST', body: { p_range: range } });
    return json(res, 200, stats);
  } catch (e) {
    console.error('stats failed', e.message);
    return json(res, 502, { error: 'stats_failed' });
  }
};
