const h = require('../../lib/handlers.js');
module.exports = (req, res) => req.method === 'GET' ? h.adminOrders(req, res) : h.json(res, 405, { error: 'method_not_allowed' });
