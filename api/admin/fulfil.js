const h = require('../../lib/handlers.js');
module.exports = (req, res) => req.method === 'POST' ? h.adminFulfil(req, res) : h.json(res, 405, { error: 'method_not_allowed' });
