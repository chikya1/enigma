'use strict';
// Shared helpers for the Enigma serverless functions. No npm packages needed.
const crypto = require('crypto');

const env = (k) => (process.env[k] || '').trim();

const ID = /^[A-Za-z0-9_-]{8,64}$/;           // visitor / session ids made by the browser
const MAX_CHARS = 600000;                      // ~400 pages

function json(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
function empty(res, status) { res.statusCode = status || 204; res.end(); }

function readBody(req) {
  let b = req.body;
  if (b == null || b === '') return {};
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') { try { return JSON.parse(b); } catch (e) { return {}; } }
  return typeof b === 'object' ? b : {};
}

// constant-time comparison of two strings
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---- Supabase (REST, service key — server only) ----
const supaReady = () => Boolean(env('SUPABASE_URL') && env('SUPABASE_SERVICE_KEY'));
async function supa(path, opts) {
  opts = opts || {};
  const key = env('SUPABASE_SERVICE_KEY');
  // Old-style keys (service_role, start with "eyJ") are JWTs and go in Authorization too.
  // New-style secret keys (start with "sb_secret_") are NOT JWTs and must only be sent as apikey.
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + key;
  if (opts.prefer) headers.Prefer = opts.prefer;
  const r = await fetch(env('SUPABASE_URL').replace(/\/+$/, '') + '/rest/v1/' + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error('supabase ' + (opts.method || 'GET') + ' ' + path.split('?')[0] + ' -> ' + r.status + ' ' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}

// ---- Razorpay ----
const rzpReady = () => Boolean(env('RAZORPAY_KEY_ID') && env('RAZORPAY_KEY_SECRET'));
async function rzp(path, opts) {
  opts = opts || {};
  const auth = Buffer.from(env('RAZORPAY_KEY_ID') + ':' + env('RAZORPAY_KEY_SECRET')).toString('base64');
  const r = await fetch('https://api.razorpay.com/v1/' + path, {
    method: opts.method || 'GET',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error('razorpay ' + path + ' -> ' + r.status + ' ' + ((data.error && data.error.description) || ''));
    e.status = r.status;
    throw e;
  }
  return data;
}

// price per encryption, in paise. Change it in Vercel (PRICE_PAISE) — no code change needed.
function pricePaise() {
  const n = parseInt(env('PRICE_PAISE') || '1000', 10);
  return Number.isInteger(n) && n >= 100 && n <= 1000000 ? n : 1000;
}


// ---- Owner settings (payments on/off + price), stored in Supabase table enigma_settings ----
// If the table is missing or unreachable we fall back to: payments ON, price from PRICE_PAISE (default Rs 10).
let _settingsCache = { t: 0, v: null };
async function getSettings(force) {
  const defaults = { enabled: true, price_paise: pricePaise() };
  if (!supaReady()) return defaults;
  if (!force && _settingsCache.v && Date.now() - _settingsCache.t < 15000) return _settingsCache.v;
  try {
    const rows = await supa('enigma_settings?select=value&key=eq.payments');
    const v = (rows && rows[0] && rows[0].value) || {};
    const price = Number.isInteger(v.price_paise) && v.price_paise >= 100 && v.price_paise <= 1000000 ? v.price_paise : defaults.price_paise;
    const out = { enabled: v.enabled !== false, price_paise: price };
    _settingsCache = { t: Date.now(), v: out };
    return out;
  } catch (e) {
    console.error('settings read failed', e.message);
    return defaults;
  }
}
function clearSettingsCache() { _settingsCache = { t: 0, v: null }; }

module.exports = { getSettings, clearSettingsCache, env, ID, MAX_CHARS, json, empty, readBody, safeEqual, supa, supaReady, rzp, rzpReady, pricePaise };
