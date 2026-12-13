/* Order creation: validation + server-side pricing (the browser is never trusted for prices or the total). */
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const ship = require('../public/shipping-core.js');
const store = require('./store.js');
const coupons = require('./coupons.js');

const CATALOG = process.env.PRODUCTS_FILE ? JSON.parse(fs.readFileSync(process.env.PRODUCTS_FILE, 'utf8')) : require('../products.json'); // require() so the bundler includes it
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I - easy to type as a Swish message

function newReference() {
  let s = 'UF-'; for (let i = 0; i < 4; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}
const newToken = () => crypto.randomBytes(32).toString('hex'); // 256-bit verificationToken, never sent to the customer's browser

const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 120;
const phoneOk = v => /^\+?\d{7,15}$/.test(v.replace(/[\s\-()]/g, ''));
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);

class OrderError extends Error { constructor(code) { super(code); this.code = code; } }

/* Server-side pricing of the cart lines (shared by order creation and coupon checks).
   A line is one pack: { pack: 1-4, towels: [{ color, size } x pack], qty }. Every towel in a multi-pack has its own color and size.
   Legacy shape { color, size, pack, qty } is still accepted (all towels in the pack identical). */
function priceItems(list) {
  const T = CATALOG.towel, lines = new Map();
  for (const it of Array.isArray(list) ? list : []) {
    const gift = !!(it && it.gift), pack = it && it.pack != null ? Number(it.pack) : 1, qty = Math.floor(Number(it && it.qty));
    if ((gift && pack !== 1) || !(pack === 1 || (T.packs && Object.hasOwn(T.packs, pack))) || !(qty >= 1 && qty <= 50)) throw new OrderError('invalid_items');
    const towels = Array.isArray(it.towels) ? it.towels : Array.from({ length: pack }, () => ({ color: it.color, size: it.size }));
    if (towels.length !== pack) throw new OrderError('invalid_items');
    const keys = towels.map(w => {
      const color = w && w.color, size = w && w.size;
      if (typeof color !== 'string' || !Object.hasOwn(T.colors, color) || typeof size !== 'string' || !Object.hasOwn(T.sizes, size)) throw new OrderError('invalid_items');
      return color + '.' + size;
    }).sort(); // order inside a pack does not matter: identical packs merge into one line
    const k = pack + '|' + keys.join('+') + (gift ? '|gift' : ''); lines.set(k, (lines.get(k) || 0) + qty);
  }
  if (!lines.size) throw new OrderError('empty_cart');
  const items = [...lines].map(([k, qty]) => {
    const [p, joined, g] = k.split('|'), gift = g === 'gift', pack = Number(p), picks = joined.split('+').map(x => x.split('.'));
    const sizes = picks.map(([, sk]) => T.sizes[sk]), extra = sizes.reduce((a, s) => a + (s.buttons - T.baseButtons) * T.pricePerExtraButton, 0);
    const label = (lang) => picks.map(([ck, sk]) => (lang === 'en' ? T.colors[ck].nameEn : T.colors[ck].name) + ' ' + T.sizes[sk].label).join(', ');
    const one = pack === 1, [ck, sk] = picks[0], s0 = T.sizes[sk];
    return { id: 'towel-p' + pack + '-' + joined + (gift ? '-gift' : ''), pack, gift, towels: picks.map(([c, sz]) => ({ color: c, size: sz })), color: ck, size: sk, buttons: sizes.reduce((a, s) => a + s.buttons, 0), qty, weightG: T.weightG * pack,
      price: (gift ? T.giftBasePrice : one ? T.basePrice : T.packs[pack].basePrice) + extra, // unit price, always computed here - never taken from the browser
      name: one ? T.name + ' – ' + T.colors[ck].name + ', ' + s0.label + ' (' + s0.buttons + ' knappar)' + (gift ? ' – presentpaket (presentbox ingår)' : '') : T.name + ' – ' + pack + '-pack: ' + label('sv'),
      nameEn: one ? T.nameEn + ' – ' + T.colors[ck].nameEn + ', ' + s0.label + ' (' + s0.buttons + ' buttons)' + (gift ? ' – gift pack (gift box included)' : '') : T.nameEn + ' – ' + pack + '-pack: ' + label('en') };
  });
  const itemsTotal = items.reduce((a, i) => a + i.price * i.qty, 0);
  const weightG = items.reduce((a, i) => a + i.weightG * i.qty, 0);
  return { items, itemsTotal, weightG };
}

async function createDraft(body) {
  const c = body.customer || {}, d = body.delivery || {};
  const customer = { name: clean(c.name, 80), email: clean(c.email, 120), phone: clean(c.phone, 30) };
  if (customer.name.length < 2) throw new OrderError('invalid_name');
  if (!emailOk(customer.email)) throw new OrderError('invalid_email');
  if (!phoneOk(customer.phone)) throw new OrderError('invalid_phone');

  const { items, itemsTotal, weightG } = priceItems(body.items);
  let coupon = null;
  if (body.coupon) { try { coupon = coupons.apply(body.coupon, itemsTotal); } catch (e) { throw new OrderError(e.code || 'invalid_coupon'); } }
  const discount = coupon ? coupon.discount : 0;

  let delivery, shipping = null, shippingTotal = 0;
  if (d.method === 'pickup') delivery = { method: 'school_pickup' };
  else if (d.method === 'ship') {
    throw new OrderError('shipping_unavailable'); // temporarily disabled: pickup only
    const postal = ship.normalizePostal(d.postal_code), street = clean(d.street, 100), city = clean(d.city, 60);
    if (!postal) throw new OrderError('invalid_postal_code');
    if (street.length < 3 || city.length < 2) throw new OrderError('invalid_address');
    shipping = ship.quote(weightG); shippingTotal = shipping.price;
    delivery = { method: 'ship', country: 'SE', postal_code: postal, street, city };
  } else throw new OrderError('invalid_delivery');

  const total = itemsTotal - discount + shippingTotal;
  if (!(total > 0)) throw new OrderError('zero_total'); // Swish cannot take 0 kr - set prices in products.json

  for (let n = 0; n < 10; n++) { // reference is reserved atomically; retry on the (rare) collision
    const order = {
      id: newReference(), token: newToken(), status: 'DRAFT', lang: body.lang === 'en' ? 'en' : 'sv', currency: 'SEK',
      createdAt: new Date().toISOString(), submittedAt: null, paidAt: null,
      customer, delivery, items, weightG, itemsTotal, coupon, discount, shipping, shippingTotal, total,
      adminNotifiedAt: null, adminEmailError: null, receiptSentAt: null, receiptEmailError: null
    };
    if (await store.create(order)) return order;
  }
  throw new Error('could not allocate an order reference');
}

// constant-time compare of the secret link token
function tokenMatches(order, token) {
  const a = crypto.createHash('sha256').update(String(token || '')).digest();
  const b = crypto.createHash('sha256').update(order.token).digest();
  return crypto.timingSafeEqual(a, b);
}
module.exports = { createDraft, priceItems, tokenMatches, OrderError };
