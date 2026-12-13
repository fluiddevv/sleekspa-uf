const h = require('../../lib/handlers.js');
module.exports = (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') return h.json(res, 405, { error: 'method_not_allowed' });
  const q = new URLSearchParams(); for (const k of ['orderId', 'token']) if (typeof req.query[k] === 'string') q.set(k, req.query[k]);
  return h.confirm(req, res, q, req.method === 'POST');
};
