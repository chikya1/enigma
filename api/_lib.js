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
  const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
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

module.exports = { env, ID, MAX_CHARS, json, empty, readBody, safeEqual, supa, supaReady, rzp, rzpReady, pricePaise };
