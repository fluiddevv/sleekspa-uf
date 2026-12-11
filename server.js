/* Tiny zero-dependency server: serves the site and POST /api/shipping (Fraktjakt, with fallback).
   Run: cp .env.example .env && node server.js */
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path');
const core = require('./shipping-core.js');

// minimal .env loader
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {}

const { FRAKTJAKT_CONSIGNOR_ID: ID, FRAKTJAKT_CONSIGNOR_KEY: KEY } = process.env;
const API_URL = process.env.FRAKTJAKT_API_URL || 'https://testapi.fraktjakt.se/fraktjakt/query_xml'; // production: https://api.fraktjakt.se/fraktjakt/query_xml
const PORT = process.env.PORT || 3000;
const PARCEL_CM = { l: +process.env.PARCEL_LENGTH_CM || 30, w: +process.env.PARCEL_WIDTH_CM || 20, h: +process.env.PARCEL_HEIGHT_CM || 10 };
const xmlEsc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

function buildXml(postal, plan) {
  const parcel = '<parcel><weight>' + (plan.parcelWeightG / 1000).toFixed(2) + '</weight><length>' + PARCEL_CM.l + '</length><width>' + PARCEL_CM.w + '</width><height>' + PARCEL_CM.h + '</height></parcel>';
  return '<?xml version="1.0" encoding="UTF-8"?><shipment>' +
    '<consignor><id>' + xmlEsc(ID) + '</id><key>' + xmlEsc(KEY) + '</key><currency>SEK</currency><language>sv</language><encoding>UTF-8</encoding><api_version>3.1.2</api_version></consignor>' +
    '<from><postal_code>' + core.ORIGIN_POSTAL + '</postal_code><country_code>SE</country_code></from>' +
    '<to><postal_code>' + postal.replace(' ', '') + '</postal_code><country_code>SE</country_code></to>' +
    '<parcels>' + parcel.repeat(plan.parcels) + '</parcels></shipment>';
}

function postXml(xml) {
  return new Promise((resolve, reject) => {
    const u = new URL(API_URL);
    const req = https.request(u, { method: 'POST', timeout: 6000, headers: { 'Content-Type': 'text/xml; charset=UTF-8', 'Content-Length': Buffer.byteLength(xml) } }, res => {
      let b = ''; res.setEncoding('utf8'); res.on('data', d => b += d);
      res.on('end', () => res.statusCode < 300 ? resolve(b) : reject(new Error('HTTP ' + res.statusCode)));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(xml);
  });
}

function parseProducts(xml, plan) {
  const tag = (b, t) => { const m = b.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>')); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
  return (xml.match(/<shipping_product>[\s\S]*?<\/shipping_product>/g) || []).map(b => {
    const name = tag(b, 'name') || tag(b, 'description');
    const price = Math.ceil(parseFloat(tag(b, 'price').replace(',', '.')));
    return { id: 'fj-' + tag(b, 'id'), carrier: tag(b, 'shipper_name') || name.split(' ')[0], name, price, eta: tag(b, 'arrival_time'),
      type: /hem|home|door|dörr/i.test(name) ? 'home' : 'service_point' };
  }).filter(o => o.id !== 'fj-' && isFinite(o.price)).sort((a, b) => a.price - b.price);
}

async function shipping(body) {
  const postal = core.normalizePostal(body.postal_code);
  if (String(body.country).toUpperCase() !== 'SE') return [400, { error: 'country_not_supported' }];
  if (!postal) return [400, { error: 'invalid_postal_code' }];
  const plan = core.planParcels(+body.items_weight_g || 0);
  const meta = { postal_code: postal, parcels: plan.parcels, parcel_weight_g: plan.parcelWeightG, total_weight_g: plan.totalWeightG, currency: 'SEK', vat: 0 };
  if (ID && KEY) {
    try {
      const options = parseProducts(await postXml(buildXml(postal, plan)), plan);
      if (options.length) return [200, { ...meta, source: 'fraktjakt', options }];
      console.warn('Fraktjakt returned no shipping products - using fallback');
    } catch (e) { console.warn('Fraktjakt failed - using fallback:', e.message); }
  }
  return [200, { ...meta, source: 'fallback', options: core.fallbackOptions(plan) }];
}

const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/index.html': ['index.html', 'text/html; charset=utf-8'], '/shipping-core.js': ['shipping-core.js', 'text/javascript'] };
http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'POST' && url === '/api/shipping') {
    let b = ''; req.on('data', d => { b += d; if (b.length > 1e5) req.destroy(); });
    req.on('end', async () => {
      let out; try { out = await shipping(JSON.parse(b || '{}')); } catch (e) { out = [400, { error: 'bad_request' }]; }
      res.writeHead(out[0], { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out[1]));
    });
  } else if (req.method === 'GET' && FILES[url]) { // whitelist only - never serve .env
    res.writeHead(200, { 'Content-Type': FILES[url][1] }); res.end(fs.readFileSync(path.join(__dirname, FILES[url][0])));
  } else { res.writeHead(404); res.end('Not found'); }
}).listen(PORT, () => console.log('SleekSpa on http://localhost:' + PORT + (ID && KEY ? ' (Fraktjakt live)' : ' (fallback rates - no Fraktjakt keys)')));
