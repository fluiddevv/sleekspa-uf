/* Shared shipping logic (browser + Node). Sweden only, no VAT, prices in SEK. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShippingCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const PACKAGING_G = 250;      // packaging buffer added to every order
  const MAX_PARCEL_G = 5000;    // heaviest single parcel we ship
  const DEFAULT_ITEM_G = 400;   // used if a cart item has no weight
  const ORIGIN_POSTAL = '11266'; // Stora Essingen, Stockholm
  // Fallback weight tiers (SEK per parcel). ESTIMATES - replace with your real rates.
  const TIERS = [
    { maxG: 1000, price: 59 },
    { maxG: 2000, price: 79 },
    { maxG: 3000, price: 99 },
    { maxG: 5000, price: 119 }
  ];

  // "11266", "112 66", "112-66" -> "112 66"; anything else -> null (Swedish codes never start with 0)
  function normalizePostal(raw) {
    const d = String(raw == null ? '' : raw).replace(/[\s-]/g, '');
    return /^[1-9]\d{4}$/.test(d) ? d.slice(0, 3) + ' ' + d.slice(3) : null;
  }

  // Items weight (g) -> number of parcels and weight per parcel. Each parcel carries 250 g of packaging.
  function planParcels(itemsG) {
    itemsG = Math.max(0, Math.round(itemsG || 0));
    const parcels = Math.max(1, Math.ceil(itemsG / (MAX_PARCEL_G - PACKAGING_G)));
    const totalG = itemsG + PACKAGING_G * parcels;
    return { parcels, parcelWeightG: Math.ceil(totalG / parcels), totalWeightG: totalG };
  }

  function tierPrice(parcelWeightG) {
    for (const t of TIERS) if (parcelWeightG <= t.maxG) return t.price;
    return TIERS[TIERS.length - 1].price;
  }

  function fallbackOptions(plan) {
    const base = tierPrice(plan.parcelWeightG), n = plan.parcels;
    return [
      { id: 'postnord-sp', carrier: 'PostNord', name: 'PostNord Service Point', type: 'service_point', price: base * n, eta: '2–4' },
      { id: 'dhl-sp', carrier: 'DHL', name: 'DHL Service Point', type: 'service_point', price: (base + 10) * n, eta: '2–4' },
      { id: 'postnord-home', carrier: 'PostNord', name: 'PostNord Home Delivery', type: 'home', price: (base + 30) * n, eta: '2–4' }
    ];
  }

  return { PACKAGING_G, MAX_PARCEL_G, DEFAULT_ITEM_G, ORIGIN_POSTAL, TIERS, normalizePostal, planParcels, tierPrice, fallbackOptions };
});
