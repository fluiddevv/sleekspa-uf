/* Order storage: one JSON file (data/orders.json), loaded into memory, rewritten atomically on every change.
   Fine for a small UF shop on a single server process. Swap for SQLite/Postgres later if needed. */
const fs = require('fs'), path = require('path');
const FILE = process.env.ORDERS_FILE || path.join(__dirname, '..', 'data', 'orders.json');
let orders = {};
try { orders = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}

function persist() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(orders, null, 2));
  fs.renameSync(FILE + '.tmp', FILE);
}
const get = id => orders[id] || null;
function put(order) { orders[order.id] = order; persist(); return order; }
function exists(id) { return id in orders; }
function pruneDrafts(maxAgeMs) { // abandoned checkouts never reached "I have paid"
  const cut = Date.now() - maxAgeMs; let n = 0;
  for (const id in orders) if (orders[id].status === 'DRAFT' && Date.parse(orders[id].createdAt) < cut) { delete orders[id]; n++; }
  if (n) persist();
}
module.exports = { get, put, exists, pruneDrafts };
