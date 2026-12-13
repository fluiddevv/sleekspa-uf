/* Order creation: validation + server-side pricing (the browser is never trusted for prices or the total). */
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const ship = require('../shipping-core.js');
const store = require('./store.js');

const CATALOG = JSON.parse(fs.readFileSync(process.env.PRODUCTS_FILE || path.join(__dirname, '..', 'products.json'), 'utf8'));
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I - easy to type as a Swish message

function newReference() {
  for (;;) {
    let s = 'UF-'; for (let i = 0; i < 4; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
    if (!store.exists(s)) return s;
  }
}
const newToken = () => crypto.randomBytes(32).toString('hex'); // 256-bit verificationToken, never sent to the customer's browser

const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 120;
const phoneOk = v => /^\+?\d{7,15}$/.test(v.replace(/[\s\-()]/g, ''));
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);

class OrderError extends Error { constructor(code) { super(code); this.code = code; } }

function createDraft(body) {
  const c = body.customer || {}, d = body.delivery || {};
  const customer = { name: clean(c.name, 80), email: clean(c.email, 120), phone: clean(c.phone, 30) };
  if (customer.name.length < 2) throw new OrderError('invalid_name');
  if (!emailOk(customer.email)) throw new OrderError('invalid_email');
  if (!phoneOk(customer.phone)) throw new OrderError('invalid_phone');

  const lines = new Map();
  for (const it of Array.isArray(body.items) ? body.items : []) {
    const id = it && it.id, qty = Math.floor(Number(it && it.qty));
    if (typeof id !== 'string' || !Object.hasOwn(CATALOG, id) || id.startsWith('_') || !(qty >= 1 && qty <= 50)) throw new OrderError('invalid_items');
    lines.set(id, (lines.get(id) || 0) + qty);
  }
  if (!lines.size) throw new OrderError('empty_cart');
  const items = [...lines].map(([id, qty]) => ({ id, name: CATALOG[id].name, nameEn: CATALOG[id].nameEn || CATALOG[id].name, qty, price: CATALOG[id].price, weightG: CATALOG[id].weightG }));
  const itemsTotal = items.reduce((a, i) => a + i.price * i.qty, 0);
  const weightG = items.reduce((a, i) => a + i.weightG * i.qty, 0);

  let delivery, shipping = null, shippingTotal = 0;
  if (d.method === 'pickup') delivery = { method: 'school_pickup' };
  else if (d.method === 'ship') {
    const postal = ship.normalizePostal(d.postal_code), street = clean(d.street, 100), city = clean(d.city, 60);
    if (!postal) throw new OrderError('invalid_postal_code');
    if (street.length < 3 || city.length < 2) throw new OrderError('invalid_address');
    shipping = ship.quote(weightG); shippingTotal = shipping.price;
    delivery = { method: 'ship', country: 'SE', postal_code: postal, street, city };
  } else throw new OrderError('invalid_delivery');

  const total = itemsTotal + shippingTotal;
  if (!(total > 0)) throw new OrderError('zero_total'); // Swish cannot take 0 kr - set prices in products.json

  store.pruneDrafts(24 * 3600 * 1000);
  return store.put({
    id: newReference(), token: newToken(), status: 'DRAFT', lang: body.lang === 'en' ? 'en' : 'sv', currency: 'SEK',
    createdAt: new Date().toISOString(), submittedAt: null, paidAt: null,
    customer, delivery, items, weightG, itemsTotal, shipping, shippingTotal, total,
    adminNotifiedAt: null, adminEmailError: null, receiptSentAt: null, receiptEmailError: null
  });
}

// constant-time compare of the secret link token
function tokenMatches(order, token) {
  const a = crypto.createHash('sha256').update(String(token || '')).digest();
  const b = crypto.createHash('sha256').update(order.token).digest();
  return crypto.timingSafeEqual(a, b);
}
module.exports = { createDraft, tokenMatches, OrderError };
