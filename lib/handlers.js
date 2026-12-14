/* Request handlers shared by the local server (server.js) and the Vercel functions (api/). Plain Node (req, res). */
const coupons = require('./coupons.js');
const store = require('./store.js'), orders = require('./orders.js'), mail = require('./email.js');

const BASE = (process.env.PUBLIC_BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : 'http://localhost:' + (process.env.PORT || 3000))).replace(/\/$/, '');
const SWISH = String(process.env.SWISH_NUMBER || process.env.NEXT_PUBLIC_SWISH_NUMBER || '').replace(/\D/g, '');
const ADMIN = process.env.ADMIN_EMAIL;

/* ---------- helpers ---------- */
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const html = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); res.end(body); };
async function readJson(req) { // Vercel pre-parses JSON bodies into req.body; the local server streams them
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  let b = ''; for await (const d of req) { b += d; if (b.length > 2e5) throw new Error('too large'); }
  return JSON.parse(b || '{}');
}
const clientIp = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown';

// public view of an order: NEVER includes the verification token
const swishPayload = o => ({ version: 1, payee: { value: SWISH, editable: false }, amount: { value: o.total, editable: false }, message: { value: o.id, editable: false } });
const publicOrder = o => ({ reference: o.id, status: o.status, currency: 'SEK', itemsTotal: o.itemsTotal, discount: o.discount || 0, shippingTotal: o.shippingTotal, total: o.total,
  swish: { number: SWISH, url: 'swish://payment?data=' + encodeURIComponent(JSON.stringify(swishPayload(o))) } });

/* ---------- step 1: create the order reference + token (status DRAFT) ---------- */
async function prepare(req, res) {
  if (!SWISH) return json(res, 503, { error: 'swish_not_configured' });
  if (await store.hit('prepare:' + clientIp(req), 60) > 20) return json(res, 429, { error: 'rate_limited' });
  let o;
  try { o = await orders.createDraft(await readJson(req)); }
  catch (e) {
    if (e.code) return json(res, 400, { error: e.code });
    console.error('prepare failed:', e.message); return json(res, e instanceof SyntaxError ? 400 : 500, { error: e instanceof SyntaxError ? 'bad_request' : 'server_error' });
  }
  json(res, 200, publicOrder(o));
}

/* ---------- step 2: "I have completed the Swish payment" -> PENDING_PAYMENT + admin email ---------- */
async function submit(req, res, ref) {
  let o = await store.get(ref);
  if (!o) return json(res, 404, { error: 'not_found' });
  if (o.status === 'PAID') return json(res, 200, publicOrder(o));
  if (await store.lock('submit:' + ref, 60)) { // one request at a time per order, so a double click can't send two admin emails
    try {
      o = await store.get(ref);
      if (o.status === 'DRAFT') { o.status = 'PENDING_PAYMENT'; o.submittedAt = new Date().toISOString(); await store.put(o); }
      if (!o.adminNotifiedAt) {
        try {
          const url = BASE + '/api/orders/confirm?orderId=' + encodeURIComponent(o.id) + '&token=' + o.token;
          await mail.send({ to: ADMIN, ...mail.adminEmail(o, url) });
          o.adminNotifiedAt = new Date().toISOString(); o.adminEmailError = null;
        } catch (e) { o.adminEmailError = e.message; console.error('Admin email failed for ' + o.id + ':', e.message); }
        await store.put(o);
      }
    } finally { await store.unlock('submit:' + ref); }
  } else o = await store.get(ref);
  json(res, 200, { ...publicOrder(o), adminNotified: !!o.adminNotifiedAt });
}

/* ---------- Swish QR (pre-filled with number, amount and reference) via Swish's public QR generator ---------- */
/* ---------- coupon check (preview only: the real discount is recomputed when the order is created) ---------- */
async function coupon(req, res) {
  if (await store.hit('coupon:' + clientIp(req), 60) > 30) return json(res, 429, { error: 'rate_limited' });
  try {
    const b = await readJson(req), { itemsTotal } = orders.priceItems(b.items), c = coupons.apply(b.code, itemsTotal);
    json(res, 200, { code: c.code, discount: c.discount, itemsTotal });
  } catch (e) { json(res, 400, { error: e.code || 'bad_request' }); }
}

async function qr(res, ref) {
  const o = await store.get(ref);
  if (!o || o.status === 'PAID' || !SWISH) return json(res, 404, { error: 'not_found' });
  try {
    const r = await fetch('https://mpc.getswish.net/qrg-swish/api/v1/prefilled', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ format: 'svg', size: 300, border: 1, transparent: false, payee: { value: SWISH, editable: false }, amount: { value: o.total, editable: false }, message: { value: o.id, editable: false } }) });
    if (!r.ok) throw new Error('Swish QR ' + r.status);
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=3600' }); res.end(await r.text());
  } catch (e) { console.error('QR failed:', e.message); json(res, 502, { error: 'qr_unavailable' }); }
}

/* ---------- admin: order overview (password = ADMIN_PASSWORD, sent as a Bearer token) ---------- */
async function adminAuth(req, res) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) { json(res, 503, { error: 'admin_not_configured' }); return false; }
  if (await store.hit('admin:' + clientIp(req), 60) > 30) { json(res, 429, { error: 'rate_limited' }); return false; }
  const sha = v => require('crypto').createHash('sha256').update(String(v)).digest();
  const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!require('crypto').timingSafeEqual(sha(given), sha(pw))) { json(res, 401, { error: 'unauthorized' }); return false; }
  return true;
}
const adminView = o => { const { token, ...rest } = o; return rest; }; // NEVER expose the order's secret token
async function adminOrders(req, res) {
  if (!(await adminAuth(req, res))) return;
  const all = (await store.list()).filter(o => o.status === 'PENDING_PAYMENT' || o.status === 'PAID')
    .sort((a, b) => String(b.submittedAt || b.createdAt).localeCompare(String(a.submittedAt || a.createdAt)));
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ orders: all.map(adminView) }));
}
async function adminFulfil(req, res) { // mark an order as handed over / delivered (or undo)
  if (!(await adminAuth(req, res))) return;
  let b; try { b = await readJson(req); } catch (e) { return json(res, 400, { error: 'bad_request' }); }
  const o = /^UF-[A-Z0-9]{4}$/.test(String(b.ref)) ? await store.get(b.ref) : null;
  if (!o || o.status !== 'PAID') return json(res, 404, { error: 'not_found' }); // only paid orders can be handed over
  o.fulfilledAt = b.done ? new Date().toISOString() : null; await store.put(o);
  json(res, 200, { order: adminView(o) });
}

/* ---------- one-click confirmation (admin) ---------- */
const page = (title, body, ok = true) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + mail.esc(title) + '</title>' +
  '<body style="margin:0;background:#120806;color:#c8b4a0;font-family:Helvetica,Arial,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px">' +
  '<div style="max-width:480px;width:100%;background:#251208;border:1px solid rgba(201,168,122,.25);border-top:3px solid ' + (ok ? '#c9a87a' : '#c0614f') + ';padding:40px;text-align:center">' +
  '<div style="font-size:12px;letter-spacing:.3em;text-transform:uppercase;color:#c9a87a;margin-bottom:24px">SleekSpa UF</div>' + body + '</div></body></html>';
const H2 = (t, c) => '<h2 style="color:' + (c || '#ede0cd') + ';font-weight:400;margin:0">' + t + '</h2>';

async function confirm(req, res, q, isPost) {
  let o = await store.get(q.get('orderId') || '');
  if (!o || !orders.tokenMatches(o, q.get('token'))) return html(res, 403, page('Invalid link', H2('Invalid or expired link') + '<p>This confirmation link is not valid.</p>', false));
  if (o.status === 'DRAFT') return html(res, 409, page('Not submitted', H2('Order not submitted yet') + '<p>The customer has not clicked "I have completed the Swish payment".</p>', false));
  if (process.env.CONFIRM_STEP === 'true' && !isPost && o.status !== 'PAID') { // optional extra click, protects against mail scanners that pre-open links
    return html(res, 200, page('Confirm payment', H2('Received ' + o.total + ' SEK with message ' + mail.esc(o.id) + '?') +
      '<form method="POST" action="/api/orders/confirm?orderId=' + encodeURIComponent(o.id) + '&token=' + mail.esc(q.get('token')) + '"><button style="margin-top:20px;padding:16px 28px;background:#c9a87a;border:0;color:#120806;letter-spacing:.1em;font-size:13px">Confirm Swish Payment &amp; Send Receipt</button></form>'));
  }
  let first = false, busy = false;
  if (o.status !== 'PAID' || !o.receiptSentAt) {
    if (await store.lock('confirm:' + o.id, 60)) { // exactly one request marks it PAID and sends the receipt; a second click never sends again
      try {
        o = await store.get(o.id);
        if (o.status !== 'PAID') { o.status = 'PAID'; o.paidAt = new Date().toISOString(); first = true; await store.put(o); }
        if (!o.receiptSentAt) {
          try { await mail.send({ to: o.customer.email, bcc: process.env.RECEIPT_BCC_ADMIN === 'true' ? ADMIN : undefined, ...mail.customerEmail(o) }); o.receiptSentAt = new Date().toISOString(); o.receiptEmailError = null; }
          catch (e) { o.receiptEmailError = e.message; console.error('Receipt failed for ' + o.id + ':', e.message); }
          await store.put(o);
        }
      } finally { await store.unlock('confirm:' + o.id); }
    } else { busy = true; o = await store.get(o.id); }
  }
  const summary = '<p style="margin:16px 0 0">Order <b style="color:#ede0cd">' + mail.esc(o.id) + '</b> &middot; ' + o.total + ' SEK<br>' + mail.esc(o.customer.name) + ' &middot; ' + mail.esc(o.customer.email) + '</p>';
  let note;
  if (o.receiptSentAt) note = first ? H2('Payment confirmed &amp; customer receipt sent!') : H2('Already confirmed') + '<p>Paid ' + mail.esc(o.paidAt) + '. The receipt was already sent &ndash; nothing more was sent now.</p>';
  else if (busy) note = H2('Already confirmed') + '<p>The receipt is being sent.</p>';
  else note = H2('Payment confirmed, but the receipt email failed', '#d9806e') + '<p>' + mail.esc(o.receiptEmailError || 'unknown error') + '</p><p>Reload this page to retry sending it.</p>';
  html(res, 200, page('Payment confirmed', note + summary, !!o.receiptSentAt));
}

// any unexpected error (e.g. database not configured) becomes a logged 500 instead of a crashed function
const safe = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.error(fn.name + ' failed:', e.message); const res = a.find(x => x && typeof x.writeHead === 'function'); if (res && !res.headersSent) json(res, 500, { error: 'server_error' }); } };
module.exports = { adminOrders: safe(adminOrders), adminFulfil: safe(adminFulfil), coupon: safe(coupon), prepare: safe(prepare), submit: safe(submit), qr: safe(qr), confirm: safe(confirm), json };
