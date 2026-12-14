/* Local development server (zero extra dependencies): serves public/ and the same API handlers that run on Vercel.
   Run:  cp .env.example .env  (fill it in)  &&  npm install  &&  node server.js                                   */
const http = require('http'), fs = require('fs'), path = require('path');

try { // minimal .env loader
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {}

const h = require('./lib/handlers.js');
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', ico: 'image/x-icon', webp: 'image/webp' };

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost'), p = u.pathname;
    if (req.method === 'POST' && p === '/api/orders/prepare') return await h.prepare(req, res);
    if (req.method === 'GET' && p === '/api/admin/orders') return await h.adminOrders(req, res);
    if (req.method === 'POST' && p === '/api/admin/fulfil') return await h.adminFulfil(req, res);
    if (req.method === 'POST' && p === '/api/coupons/validate') return await h.coupon(req, res);
    if (p === '/api/orders/confirm' && (req.method === 'GET' || req.method === 'POST')) return await h.confirm(req, res, u.searchParams, req.method === 'POST');
    let m;
    if (req.method === 'POST' && (m = p.match(/^\/api\/orders\/(UF-[A-Z0-9]{4})\/submit$/))) return await h.submit(req, res, m[1]);
    if (req.method === 'GET' && (m = p.match(/^\/api\/orders\/(UF-[A-Z0-9]{4})\/qr$/))) return await h.qr(res, m[1]);
    if (req.method === 'GET') { // static files: only inside public/
      const file = path.join(PUBLIC, p === '/' ? 'index.html' : p === '/admin' ? 'admin.html' : decodeURIComponent(p));
      const ext = path.extname(file).slice(1);
      if (file.startsWith(PUBLIC + path.sep) && TYPES[ext] && fs.existsSync(file)) { res.writeHead(200, { 'Content-Type': TYPES[ext] }); return res.end(fs.readFileSync(file)); }
    }
    res.writeHead(404); res.end('Not found');
  } catch (e) { console.error(e); if (!res.headersSent) h.json(res, 500, { error: 'server_error' }); }
}).listen(PORT, () => {
  console.log('SleekSpa on http://localhost:' + PORT);
  for (const [k, v] of [['SWISH_NUMBER', process.env.SWISH_NUMBER], ['ADMIN_EMAIL', process.env.ADMIN_EMAIL], ['GMAIL_USER', process.env.GMAIL_USER], ['GMAIL_APP_PASSWORD', process.env.GMAIL_APP_PASSWORD]]) if (!v && process.env.EMAIL_DRY_RUN !== 'true') console.warn('! ' + k + ' is not set');
});
