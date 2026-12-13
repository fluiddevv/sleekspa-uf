/* SleekSpa UF server (zero dependencies, Node 18+): serves the site and the Swish order API.
   Run:  cp .env.example .env  (fill it in)  &&  node server.js                                   */
const http = require('http'), fs = require('fs'), path = require('path');

try { // minimal .env loader
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {}

const store = require('./lib/store.js'), orders = require('./lib/orders.js'), mail = require('./lib/email.js');
const PORT = process.env.PORT || 3000;
const BASE = (process.env.PUBLIC_BASE_URL || 'http://localhost:' + PORT).replace(/\/$/, '');
const SWISH = String(process.env.SWISH_NUMBER || process.env.NEXT_PUBLIC_SWISH_NUMBER || '').replace(/\D/g, '');
const ADMIN = process.env.ADMIN_EMAIL;
const receiptInFlight = new Set();

/* ---------- helpers ---------- */
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const html = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); res.end(body); };
const readBody = req => new Promise((ok, no) => { let b = ''; req.on('data', d => { b += d; if (b.length > 2e5) { req.destroy(); no(new Error('too large')); } }); req.on('end', () => ok(b)); });
const hits = new Map(); // tiny per-IP rate limit for order creation
function limited(ip) { const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 60000); a.push(now); hits.set(ip, a); return a.length > 20; }

// public view of an order: NEVER includes the verification token
const swishPayload = o => ({ version: 1, payee: { value: SWISH, editable: false }, amount: { value: o.total, editable: false }, message: { value: o.id, editable: false } });
const publicOrder = o => ({ reference: o.id, status: o.status, currency: 'SEK', itemsTotal: o.itemsTotal, shippingTotal: o.shippingTotal, total: o.total,
  swish: { number: SWISH, url: 'swish://payment?data=' + encodeURIComponent(JSON.stringify(swishPayload(o))) } });

/* ---------- Swish checkout: step 1, create the order reference + token (status DRAFT) ---------- */
async function prepare(req, res) {
  if (!SWISH) return json(res, 503, { error: 'swish_not_configured' });
  if (limited(req.socket.remoteAddress)) return json(res, 429, { error: 'rate_limited' });
  let o;
  try { o = orders.createDraft(JSON.parse(await readBody(req) || '{}')); }
  catch (e) { return json(res, 400, { error: e.code || 'bad_request' }); }
  json(res, 200, publicOrder(o));
}

/* ---------- step 2: "I have completed the Swish payment" -> PENDING_PAYMENT + admin email ---------- */
async function submit(req, res, ref) {
  const o = store.get(ref);
  if (!o) return json(res, 404, { error: 'not_found' });
  if (o.status === 'PAID') return json(res, 200, publicOrder(o));
  if (o.status === 'DRAFT') { o.status = 'PENDING_PAYMENT'; o.submittedAt = new Date().toISOString(); store.put(o); }
  if (!o.adminNotifiedAt) { // first click sends the mail; a second click (or reload) retries only if the first send failed
    try {
      const url = BASE + '/api/orders/confirm?orderId=' + encodeURIComponent(o.id) + '&token=' + o.token;
      await mail.send({ to: ADMIN, ...mail.adminEmail(o, url) });
      o.adminNotifiedAt = new Date().toISOString(); o.adminEmailError = null;
    } catch (e) { o.adminEmailError = e.message; console.error('Admin email failed for ' + o.id + ':', e.message); }
    store.put(o);
  }
  json(res, 200, { ...publicOrder(o), adminNotified: !!o.adminNotifiedAt });
}

/* ---------- Swish QR (pre-filled with number, amount and reference) via Swish's public QR generator ---------- */
const qrCache = new Map();
async function qr(res, ref) {
  const o = store.get(ref);
  if (!o || o.status === 'PAID' || !SWISH) return json(res, 404, { error: 'not_found' });
  try {
    if (!qrCache.has(o.id)) {
      const r = await fetch('https://mpc.getswish.net/qrg-swish/api/v1/prefilled', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ format: 'svg', size: 300, border: 1, transparent: false, payee: { value: SWISH, editable: false }, amount: { value: o.total, editable: false }, message: { value: o.id, editable: false } }) });
      if (!r.ok) throw new Error('Swish QR ' + r.status);
      qrCache.set(o.id, await r.text());
    }
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=3600' }); res.end(qrCache.get(o.id));
  } catch (e) { console.error('QR failed:', e.message); json(res, 502, { error: 'qr_unavailable' }); }
}

/* ---------- one-click confirmation (admin) ---------- */
const page = (title, body, ok = true) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + mail.esc(title) + '</title>' +
  '<body style="margin:0;background:#120806;color:#c8b4a0;font-family:Helvetica,Arial,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px">' +
  '<div style="max-width:480px;width:100%;background:#251208;border:1px solid rgba(201,168,122,.25);border-top:3px solid ' + (ok ? '#c9a87a' : '#c0614f') + ';padding:40px;text-align:center">' +
  '<div style="font-size:12px;letter-spacing:.3em;text-transform:uppercase;color:#c9a87a;margin-bottom:24px">SleekSpa UF</div>' + body + '</div></body></html>';

async function confirm(req, res, q, isPost) {
  const o = store.get(q.get('orderId') || '');
  if (!o || !orders.tokenMatches(o, q.get('token'))) return html(res, 403, page('Invalid link', '<h2 style="color:#ede0cd;font-weight:400">Invalid or expired link</h2><p>This confirmation link is not valid.</p>', false));
  if (o.status === 'DRAFT') return html(res, 409, page('Not submitted', '<h2 style="color:#ede0cd;font-weight:400">Order not submitted yet</h2><p>The customer has not clicked "I have completed the Swish payment".</p>', false));
  if (process.env.CONFIRM_STEP === 'true' && !isPost && o.status !== 'PAID') { // optional extra click, protects against mail scanners that pre-open links
    return html(res, 200, page('Confirm payment', '<h2 style="color:#ede0cd;font-weight:400">Received ' + o.total + ' SEK with message ' + mail.esc(o.id) + '?</h2>' +
      '<form method="POST" action="/api/orders/confirm?orderId=' + encodeURIComponent(o.id) + '&token=' + mail.esc(q.get('token')) + '"><button style="margin-top:20px;padding:16px 28px;background:#c9a87a;border:0;color:#120806;letter-spacing:.1em;font-size:13px">Confirm Swish Payment &amp; Send Receipt</button></form>'));
  }
  const first = o.status !== 'PAID';
  if (first) { o.status = 'PAID'; o.paidAt = new Date().toISOString(); store.put(o); } // set synchronously: a second click sees PAID
  let note = '';
  if (!o.receiptSentAt && !receiptInFlight.has(o.id)) { // idempotent: the receipt is only ever sent once
    receiptInFlight.add(o.id);
    try { await mail.send({ to: o.customer.email, bcc: process.env.RECEIPT_BCC_ADMIN === 'true' ? ADMIN : undefined, ...mail.customerEmail(o) }); o.receiptSentAt = new Date().toISOString(); o.receiptEmailError = null; }
    catch (e) { o.receiptEmailError = e.message; console.error('Receipt failed for ' + o.id + ':', e.message); }
    finally { receiptInFlight.delete(o.id); store.put(o); }
  }
  const summary = '<p style="margin:16px 0 0">Order <b style="color:#ede0cd">' + mail.esc(o.id) + '</b> &middot; ' + o.total + ' SEK<br>' + mail.esc(o.customer.name) + ' &middot; ' + mail.esc(o.customer.email) + '</p>';
  if (o.receiptSentAt) note = first ? '<h2 style="color:#ede0cd;font-weight:400;margin:0">Payment confirmed &amp; customer receipt sent!</h2>' : '<h2 style="color:#ede0cd;font-weight:400;margin:0">Already confirmed</h2><p>Paid ' + mail.esc(o.paidAt) + '. The receipt was already sent &ndash; nothing more was sent now.</p>';
  else if (receiptInFlight.has(o.id)) note = '<h2 style="color:#ede0cd;font-weight:400;margin:0">Already confirmed</h2><p>The receipt is being sent.</p>';
  else note = '<h2 style="color:#d9806e;font-weight:400;margin:0">Payment confirmed, but the receipt email failed</h2><p>' + mail.esc(o.receiptEmailError || 'unknown error') + '</p><p>Reload this page to retry sending it.</p>';
  html(res, 200, page('Payment confirmed', note + summary, !!o.receiptSentAt));
}

/* ---------- router ---------- */
const STATIC = { '/': 'index.html', '/index.html': 'index.html', '/shipping-config.js': 'shipping-config.js', '/shipping-core.js': 'shipping-core.js' };
const ASSET = /^\/(css|js|assets)\/[a-z0-9-]+\.(css|js|jpg)$/; // only these folders/extensions are served: .env, lib/, data/ and server.js never are
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', jpg: 'image/jpeg' };
http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, BASE), p = u.pathname;
    if (req.method === 'POST' && p === '/api/orders/prepare') return await prepare(req, res);
    if (p === '/api/orders/confirm' && (req.method === 'GET' || req.method === 'POST')) return await confirm(req, res, u.searchParams, req.method === 'POST');
    let m;
    if (req.method === 'POST' && (m = p.match(/^\/api\/orders\/(UF-[A-Z0-9]{4})\/submit$/))) return await submit(req, res, m[1]);
    if (req.method === 'GET' && (m = p.match(/^\/api\/orders\/(UF-[A-Z0-9]{4})\/qr$/))) return await qr(res, m[1]);
    const file = STATIC[p] || (ASSET.test(p) ? p.slice(1) : null);
    if (req.method === 'GET' && file && fs.existsSync(path.join(__dirname, file))) { res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] }); return res.end(fs.readFileSync(path.join(__dirname, file))); }
    res.writeHead(404); res.end('Not found');
  } catch (e) { console.error(e); if (!res.headersSent) json(res, 500, { error: 'server_error' }); }
}).listen(PORT, () => {
  console.log('SleekSpa on ' + BASE);
  for (const [k, v] of [['SWISH_NUMBER', SWISH], ['ADMIN_EMAIL', ADMIN], ['GMAIL_USER', process.env.GMAIL_USER], ['GMAIL_APP_PASSWORD', process.env.GMAIL_APP_PASSWORD]]) if (!v && process.env.EMAIL_DRY_RUN !== 'true') console.warn('! ' + k + ' is not set');
});
