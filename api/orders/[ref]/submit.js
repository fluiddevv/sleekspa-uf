const h = require('../../../lib/handlers.js');
module.exports = (req, res) => {
  if (req.method !== 'POST') return h.json(res, 405, { error: 'method_not_allowed' });
  if (!/^UF-[A-Z0-9]{4}$/.test(req.query.ref)) return h.json(res, 404, { error: 'not_found' });
  return h.submit(req, res, req.query.ref);
};
