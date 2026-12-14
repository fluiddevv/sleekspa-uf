/* Order storage with two backends, chosen automatically:
   - Upstash Redis (REST) when UPSTASH_REDIS_REST_URL/TOKEN (or Vercel's KV_REST_API_URL/TOKEN) are set  -> use this on Vercel
   - a local JSON file (data/orders.json) otherwise                                                      -> local development
   Same async interface for both. Drafts expire after 24h; paid/pending orders are kept. */
const fs = require('fs'), path = require('path');
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const DRAFT_TTL = 24 * 3600;

/* ---------- Redis (Upstash REST) ---------- */
async function cmd(args) {
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('Redis: ' + (j.error || r.status));
  return j.result;
}
const redis = {
  kind: 'redis',
  async get(id) { const s = await cmd(['GET', 'order:' + id]); return s ? JSON.parse(s) : null; },
  async put(o) { const a = ['SET', 'order:' + o.id, JSON.stringify(o)]; if (o.status === 'DRAFT') a.push('EX', DRAFT_TTL); await cmd(a); return o; }, // SET without EX also clears the draft expiry
  async create(o) { return (await cmd(['SET', 'order:' + o.id, JSON.stringify(o), 'NX', 'EX', DRAFT_TTL])) === 'OK'; }, // atomic: false if the reference already exists
  async list() { // every stored order (drafts included - callers filter); capped for safety
    const keys = []; let cur = '0';
    do { const r = await cmd(['SCAN', cur, 'MATCH', 'order:*', 'COUNT', 500]); cur = String(r[0]); keys.push(...r[1]); } while (cur !== '0' && keys.length < 5000);
    const out = [];
    for (let i = 0; i < keys.length; i += 100) { const vals = await cmd(['MGET', ...keys.slice(i, i + 100)]); for (const v of vals) if (v) { try { out.push(JSON.parse(v)); } catch (e) {} } }
    return out;
  },
  async lock(key, ttl) { return (await cmd(['SET', 'lock:' + key, '1', 'NX', 'EX', ttl])) === 'OK'; },
  async unlock(key) { await cmd(['DEL', 'lock:' + key]); },
  async hit(key, windowSec) { const n = await cmd(['INCR', 'rl:' + key]); if (n === 1) await cmd(['EXPIRE', 'rl:' + key, windowSec]); return n; }
};

/* ---------- local JSON file ---------- */
function makeFile() {
  const FILE = process.env.ORDERS_FILE || path.join(__dirname, '..', 'data', 'orders.json');
  let orders = {}; try { orders = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
  const locks = new Set(), hits = new Map();
  const persist = () => { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(orders, null, 2)); fs.renameSync(FILE + '.tmp', FILE); };
  const prune = () => { const cut = Date.now() - DRAFT_TTL * 1000; let n = 0; for (const id in orders) if (orders[id].status === 'DRAFT' && Date.parse(orders[id].createdAt) < cut) { delete orders[id]; n++; } if (n) persist(); };
  return {
    kind: 'file',
    async get(id) { return orders[id] ? JSON.parse(JSON.stringify(orders[id])) : null; },
    async put(o) { orders[o.id] = JSON.parse(JSON.stringify(o)); persist(); return o; },
    async create(o) { prune(); if (o.id in orders) return false; orders[o.id] = JSON.parse(JSON.stringify(o)); persist(); return true; },
    async list() { return Object.values(JSON.parse(JSON.stringify(orders))); },
    async lock(key) { if (locks.has(key)) return false; locks.add(key); return true; },
    async unlock(key) { locks.delete(key); },
    async hit(key, windowSec) { const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < windowSec * 1000); a.push(now); hits.set(key, a); return a.length; }
  };
}

let impl = null;
function backend() {
  if (impl) return impl;
  if (URL_ && TOKEN) impl = redis;
  else if (process.env.VERCEL) throw new Error('Database not configured: connect Upstash Redis to this Vercel project (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)');
  else impl = makeFile();
  return impl;
}
module.exports = new Proxy({}, { get: (_, k) => (...a) => backend()[k](...a) });
