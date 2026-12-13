/* Coupon / affiliate codes, defined in coupons.json and always evaluated on the server. */
const fs = require('fs');
const COUPONS = process.env.COUPONS_FILE ? JSON.parse(fs.readFileSync(process.env.COUPONS_FILE, 'utf8')) : require('../coupons.json'); // require() so the bundler includes it

const normalize = v => String(v == null ? '' : v).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);

// returns { code, affiliate, discount } (discount in SEK, whole number) or throws an error code string
function apply(rawCode, itemsTotal) {
  const code = normalize(rawCode);
  const c = code && !code.startsWith('_') && Object.hasOwn(COUPONS, code) ? COUPONS[code] : null;
  if (!c || c.active === false) return fail('invalid_coupon');
  if (c.expires && new Date().toISOString().slice(0, 10) > c.expires) return fail('expired_coupon');
  const v = Number(c.value);
  let discount = c.type === 'percent' ? Math.round(itemsTotal * Math.min(Math.max(v, 0), 100) / 100) : c.type === 'fixed' ? Math.floor(v) : 0;
  discount = Math.max(0, Math.min(discount, itemsTotal - 1)); // never make the order free (Swish cannot take 0 kr)
  if (!(discount > 0)) return fail('invalid_coupon');
  return { code, affiliate: c.affiliate ? String(c.affiliate).slice(0, 80) : null, discount };
}
function fail(code) { const e = new Error(code); e.code = code; throw e; }
module.exports = { apply, normalize };
