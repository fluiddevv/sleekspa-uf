/* Shipping calculator logic. All numbers come from shipping-config.js (load that file first). */
(function (root, factory) {
  const cfg = (typeof module === 'object' && module.exports) ? require('./shipping-config.js') : root.SHIPPING_CONFIG;
  if (typeof module === 'object' && module.exports) module.exports = factory(cfg);
  else root.ShippingCore = factory(cfg);
})(typeof self !== 'undefined' ? self : this, function (cfg) {
  const tiers = cfg.tiers.slice().sort((a, b) => a.maxG - b.maxG);
  const maxParcelG = tiers[tiers.length - 1].maxG;

  // "11266", "112 66", "112-66" -> "112 66"; anything else -> null (Swedish codes never start with 0).
  function normalizePostal(raw) {
    const d = String(raw == null ? '' : raw).replace(/[\s-]/g, '');
    return /^[1-9]\d{4}$/.test(d) ? d.slice(0, 3) + ' ' + d.slice(3) : null;
  }

  function tierPrice(weightG) {
    for (const t of tiers) if (weightG <= t.maxG) return t.price;
    return tiers[tiers.length - 1].price;
  }

  // itemsG = sum of item weights. Adds packaging per parcel; splits evenly into
  // as many parcels as needed so that no parcel exceeds the largest tier.
  function quote(itemsG) {
    itemsG = Math.max(0, Math.round(itemsG || 0));
    const parcels = Math.max(1, Math.ceil(itemsG / (maxParcelG - cfg.packagingG)));
    const totalWeightG = itemsG + cfg.packagingG * parcels;
    const parcelWeightG = Math.ceil(totalWeightG / parcels);
    const parcelPrice = tierPrice(parcelWeightG);
    return { country: cfg.country, currency: cfg.currency, carrier: cfg.carrier, service: cfg.service,
             parcels, parcelWeightG, totalWeightG, parcelPrice, price: parcelPrice * parcels };
  }

  return { config: cfg, normalizePostal, tierPrice, quote };
});
