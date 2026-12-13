/* Email sender (Gmail SMTP) + the two email templates. Everything is in SEK, no VAT. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kr = n => n + ' SEK';

/* Sends through Gmail SMTP (nodemailer). Gmail always sends "from" the authenticated account; only the display name can differ.
   Needs GMAIL_USER + GMAIL_APP_PASSWORD (a Google "app password", not your normal password). */
const nodemailer = require('nodemailer');
let transport = null;
function getTransport() {
  if (transport) return transport;
  if (process.env.SMTP_HOST) transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +process.env.SMTP_PORT || 25, secure: false, ignoreTLS: true }); // local test server only
  else {
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) throw new Error('GMAIL_USER / GMAIL_APP_PASSWORD are not set');
    transport = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, '') } });
  }
  return transport;
}

async function send({ to, bcc, subject, html, text }) {
  const replyTo = process.env.REPLY_TO || undefined;
  if (process.env.EMAIL_DRY_RUN === 'true') { console.log('[EMAIL_DRY_RUN] to=' + to + (bcc ? ' bcc=' + bcc : '') + (replyTo ? ' reply-to=' + replyTo : '') + ' subject=' + subject + '\n' + text + '\n'); return { id: 'dry-run' }; }
  if (!to) throw new Error('no recipient');
  const user = process.env.GMAIL_USER || 'shop@localhost';
  const info = await getTransport().sendMail({ from: { name: process.env.EMAIL_FROM_NAME || 'SleekSpa UF', address: user }, to, ...(bcc ? { bcc } : {}), ...(replyTo ? { replyTo } : {}), subject, html, text });
  return { id: info.messageId };
}

const shell = body => '<div style="background:#f4efe8;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:#2b1a10"><div style="max-width:560px;margin:0 auto;background:#fff;padding:32px;border-top:4px solid #c9a87a">' +
  '<div style="font-size:13px;letter-spacing:.25em;text-transform:uppercase;color:#8a6040;margin-bottom:20px">SleekSpa UF</div>' + body + '</div></div>';

const itemName = (i, lang) => lang === 'en' ? (i.nameEn || i.name) : i.name;
const itemRows = (o, lang) => o.items.map(i => '<tr><td style="padding:6px 0">' + esc(itemName(i, lang)) + ' × ' + i.qty + '</td><td style="padding:6px 0;text-align:right">' + kr(i.price * i.qty) + '</td></tr>').join('');
const addressHtml = o => o.delivery.method === 'school_pickup' ? 'Free pickup at school (no address)' :
  esc(o.customer.name) + '<br>' + esc(o.delivery.street) + '<br>' + esc(o.delivery.postal_code) + ' ' + esc(o.delivery.city) + '<br>Sweden';
const addressText = o => o.delivery.method === 'school_pickup' ? 'Free pickup at school' :
  [o.customer.name, o.delivery.street, o.delivery.postal_code + ' ' + o.delivery.city, 'Sweden'].join('\n');

/* ---------- 1. admin: "have you received this Swish payment?" ---------- */
function adminEmail(o, confirmUrl) {
  const subject = 'Verify Swish payment: ' + kr(o.total) + ' · ' + o.id;
  const html = shell(
    '<h2 style="margin:0 0 12px;font-weight:400">Have you received a Swish payment of <b>' + kr(o.total) + '</b> with message <b>' + esc(o.id) + '</b>?</h2>' +
    '<p style="color:#6b5546;margin:0 0 24px">Check your Swish app. If the payment is there, confirm it below &ndash; the customer then gets their receipt automatically.</p>' +
    '<p style="text-align:center;margin:28px 0"><a href="' + esc(confirmUrl) + '" style="background:#2b1a10;color:#f4efe8;text-decoration:none;padding:16px 28px;font-size:15px;letter-spacing:.06em;display:inline-block">Confirm Swish Payment &amp; Send Receipt</a></p>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px"><tr><td style="padding:4px 0;color:#8a6040">Expected amount</td><td style="text-align:right"><b>' + kr(o.total) + '</b></td></tr>' +
    '<tr><td style="padding:4px 0;color:#8a6040">Swish message</td><td style="text-align:right"><b>' + esc(o.id) + '</b></td></tr></table>' +
    '<h3 style="margin:24px 0 8px;font-size:13px;letter-spacing:.15em;text-transform:uppercase;color:#8a6040">Customer</h3>' +
    '<p style="margin:0;font-size:14px;line-height:1.6">' + esc(o.customer.name) + '<br>' + esc(o.customer.email) + '<br>' + esc(o.customer.phone) + '</p>' +
    '<h3 style="margin:24px 0 8px;font-size:13px;letter-spacing:.15em;text-transform:uppercase;color:#8a6040">Delivery</h3>' +
    '<p style="margin:0;font-size:14px;line-height:1.6">' + addressHtml(o) + '</p>' +
    '<h3 style="margin:24px 0 8px;font-size:13px;letter-spacing:.15em;text-transform:uppercase;color:#8a6040">Items</h3>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px">' + itemRows(o, 'en') +
    (o.discount ? '<tr><td style="padding:6px 0;color:#6b5546">Coupon ' + esc(o.coupon.code) + (o.coupon.affiliate ? ' (affiliate: ' + esc(o.coupon.affiliate) + ')' : '') + '</td><td style="text-align:right">&minus;' + kr(o.discount) + '</td></tr>' : '') +
    '<tr><td style="padding:6px 0;color:#6b5546">Shipping' + (o.shipping ? ' (PostNord, ' + o.shipping.parcels + ' parcel' + (o.shipping.parcels > 1 ? 's' : '') + ')' : ' (school pickup)') + '</td><td style="text-align:right">' + (o.shippingTotal ? kr(o.shippingTotal) : 'Free') + '</td></tr>' +
    '<tr><td style="padding:10px 0 0;border-top:1px solid #e5dccf"><b>Total</b></td><td style="padding:10px 0 0;border-top:1px solid #e5dccf;text-align:right"><b>' + kr(o.total) + '</b></td></tr></table>' +
    '<p style="margin:28px 0 0;font-size:12px;color:#8a6040">If you have NOT received the payment, do nothing: the order stays PENDING_PAYMENT.</p>');
  const text = 'Have you received a Swish payment of ' + kr(o.total) + ' with message ' + o.id + '?\n\nCustomer: ' + o.customer.name + ' / ' + o.customer.email + ' / ' + o.customer.phone +
    '\nDelivery:\n' + addressText(o) + '\n\nItems:\n' + o.items.map(i => ' - ' + itemName(i, 'en') + ' x ' + i.qty + ': ' + kr(i.price * i.qty)).join('\n') +
    (o.discount ? '\nCoupon ' + o.coupon.code + (o.coupon.affiliate ? ' (affiliate: ' + o.coupon.affiliate + ')' : '') + ': -' + kr(o.discount) : '') + '\nShipping: ' + (o.shippingTotal ? kr(o.shippingTotal) : 'Free') + '\nTotal: ' + kr(o.total) + '\n\nConfirm Swish Payment & Send Receipt:\n' + confirmUrl;
  return { subject, html, text };
}

/* ---------- 2. customer: official order confirmation ---------- */
const L = {
  sv: { subject: o => 'Orderbekräftelse ' + o.id + ' – SleekSpa UF', h: 'Tack för din beställning!', p: 'Vi har tagit emot din Swish-betalning. Här är din orderbekräftelse.', ref: 'Ordernummer', date: 'Betaldatum',
        coupon: 'Rabattkod', items: 'Varor', ship: 'Frakt', pick: 'Hämtning i skolan', free: 'Gratis', total: 'Totalt', note: 'Alla belopp i SEK. Ingen moms tillkommer (SleekSpa är ett UF-företag).', del: 'Leverans', pickText: 'Hämtas gratis i skolan – vi hör av oss om var och när.', foot: 'Frågor? Svara på det här mejlet.' },
  en: { subject: o => 'Order confirmation ' + o.id + ' – SleekSpa UF', h: 'Thank you for your order!', p: 'We have received your Swish payment. Here is your order confirmation.', ref: 'Order number', date: 'Paid on',
        coupon: 'Coupon', items: 'Items', ship: 'Shipping', pick: 'School pickup', free: 'Free', total: 'Total', note: 'All amounts in SEK. No VAT is added (SleekSpa is a UF enterprise).', del: 'Delivery', pickText: 'Free pickup at school – we will get in touch about where and when.', foot: 'Questions? Just reply to this email.' }
};
function customerEmail(o) {
  const l = L[o.lang] || L.sv, paid = new Date(o.paidAt).toLocaleDateString(o.lang === 'en' ? 'en-GB' : 'sv-SE');
  const delivery = o.delivery.method === 'school_pickup' ? esc(l.pickText) : esc(o.customer.name) + '<br>' + esc(o.delivery.street) + '<br>' + esc(o.delivery.postal_code) + ' ' + esc(o.delivery.city);
  const html = shell('<h2 style="margin:0 0 8px;font-weight:400">' + l.h + '</h2><p style="color:#6b5546;margin:0 0 24px">' + l.p + '</p>' +
    '<p style="font-size:14px;margin:0 0 20px"><span style="color:#8a6040">' + l.ref + ':</span> <b>' + esc(o.id) + '</b><br><span style="color:#8a6040">' + l.date + ':</span> ' + paid + '</p>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px">' + itemRows(o, o.lang) +
    (o.discount ? '<tr><td style="padding:6px 0;color:#6b5546">' + l.coupon + ' ' + esc(o.coupon.code) + '</td><td style="text-align:right">&minus;' + kr(o.discount) + '</td></tr>' : '') +
    '<tr><td style="padding:6px 0;color:#6b5546">' + (o.shipping ? l.ship : l.pick) + '</td><td style="text-align:right">' + (o.shippingTotal ? kr(o.shippingTotal) : l.free) + '</td></tr>' +
    '<tr><td style="padding:10px 0 0;border-top:1px solid #e5dccf"><b>' + l.total + '</b></td><td style="padding:10px 0 0;border-top:1px solid #e5dccf;text-align:right"><b>' + kr(o.total) + '</b></td></tr></table>' +
    '<p style="font-size:12px;color:#8a6040;margin:8px 0 0">' + l.note + '</p>' +
    '<h3 style="margin:24px 0 8px;font-size:13px;letter-spacing:.15em;text-transform:uppercase;color:#8a6040">' + l.del + '</h3><p style="margin:0;font-size:14px;line-height:1.6">' + delivery + '</p>' +
    '<p style="margin:28px 0 0;font-size:12px;color:#8a6040">' + l.foot + '</p>');
  const text = l.h + '\n' + l.p + '\n\n' + l.ref + ': ' + o.id + '\n' + l.date + ': ' + paid + '\n\n' +
    o.items.map(i => itemName(i, o.lang) + ' x ' + i.qty + ': ' + kr(i.price * i.qty)).join('\n') + (o.discount ? '\n' + l.coupon + ' ' + o.coupon.code + ': -' + kr(o.discount) : '') + '\n' + (o.shipping ? l.ship : l.pick) + ': ' + (o.shippingTotal ? kr(o.shippingTotal) : l.free) + '\n' + l.total + ': ' + kr(o.total) + '\n\n' + l.note;
  return { subject: l.subject(o), html, text };
}
module.exports = { send, adminEmail, customerEmail, esc };
