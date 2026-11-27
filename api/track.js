'use strict';
const { ID, json, empty, readBody, supa, supaReady } = require('./_lib');

// Anonymous visit + click counting. It NEVER receives a message or a key — only the event name,
// a random visitor id, and a few safe details (like how many characters, not which characters).
const EVENTS = new Set([
  'page_view', 'heartbeat', 'encrypt_click', 'decrypt_click', 'encrypt_done', 'decrypt_done',
  'payment_opened', 'payment_dismissed', 'payment_failed', 'key_copy', 'output_copy',
  'download', 'upload', 'history_view', 'home_click', 'tab_switch',
]);
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime|curl\/|wget|python-requests|httpclient|facebookexternalhit/i;

const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, n) : null);
const oneOf = (v, list) => (list.indexOf(v) >= 0 ? v : null);
const hostOf = (v) => {
  const s = str(v, 300);
  if (!s) return null;
  try { return new URL(s).hostname.replace(/^www\./, '').slice(0, 100); } catch (e) { return null; }
};

function cleanMeta(m) {
  const out = {};
  if (!m || typeof m !== 'object') return out;
  const chars = Number(m.chars);
  if (Number.isFinite(chars)) out.chars = Math.max(0, Math.min(1000000, Math.round(chars)));
  const kind = str(m.kind, 12);
  if (kind && /^[a-z0-9]+$/.test(kind)) out.kind = kind;
  const code = str(m.code, 40);
  if (code) out.code = code;
  const tab = oneOf(m.tab, ['encrypt', 'decrypt']);
  if (tab) out.tab = tab;
  return out;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  if (!supaReady()) return empty(res);                                   // not set up yet: quietly do nothing
  if (BOT.test(String(req.headers['user-agent'] || ''))) return empty(res);

  const b = readBody(req);
  if (!EVENTS.has(b.type) || !ID.test(String(b.vid || '')) || !ID.test(String(b.sid || ''))) return json(res, 400, { error: 'bad_request' });

  const now = new Date().toISOString();                                  // server clock, so durations can't be faked
  const jobs = [];
  try {
    if (b.type === 'page_view') {
      const s = b.s && typeof b.s === 'object' ? b.s : {};
      const cc = String(req.headers['x-vercel-ip-country'] || '').toUpperCase();
      jobs.push(supa('enigma_sessions?on_conflict=session_id', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=minimal',
        body: {
          session_id: b.sid, visitor_id: b.vid, started_at: now, last_seen_at: now,
          is_returning: b.ret === true,
          country: /^[A-Z]{2}$/.test(cc) ? cc : null,
          device: oneOf(s.device, ['mobile', 'tablet', 'desktop']),
          referrer: hostOf(s.ref),
          utm_source: str(s.utm_source, 60), utm_medium: str(s.utm_medium, 60), utm_campaign: str(s.utm_campaign, 60),
          landing_path: str(s.path, 100),
        },
      }));
    } else {
      jobs.push(supa('enigma_sessions?session_id=eq.' + b.sid, { method: 'PATCH', prefer: 'return=minimal', body: { last_seen_at: now } }));
    }
    if (b.type !== 'heartbeat') {
      jobs.push(supa('enigma_events', { method: 'POST', prefer: 'return=minimal', body: { visitor_id: b.vid, session_id: b.sid, type: b.type, meta: cleanMeta(b.meta) } }));
    }
    await Promise.all(jobs);
  } catch (e) {
    console.error('track failed', e.message);
  }
  return empty(res);
};
