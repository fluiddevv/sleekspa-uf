/* ============================================================
   SleekSpa UF – shipping configuration  (edit this file only)
   Sweden only · no VAT (UF-företag) · all prices in SEK.
   Rates: PostNord "Skicka Direkt" online parcel, 2026.
   If PostNord changes its prices, update the numbers in `tiers`.
   ============================================================ */
(function (root, cfg) {
  if (typeof module === 'object' && module.exports) module.exports = cfg;
  else root.SHIPPING_CONFIG = cfg;
})(typeof self !== 'undefined' ? self : this, {
  country: 'SE',
  currency: 'SEK',
  carrier: 'PostNord',
  service: 'Skicka Direkt',

  // Added to every parcel for packaging / padding (grams).
  packagingG: 250,

  // Used if a product has no data-weight in index.html (grams).
  defaultItemWeightG: 400,

  // Price per parcel by total parcel weight (packaging included).
  // maxG = heaviest weight (grams) this price covers. Keep them in ascending order.
  // The largest maxG is the biggest parcel we ship: heavier orders are split into several parcels automatically.
  tiers: [
    { maxG: 1000, price: 105 },
    { maxG: 2000, price: 145 },
    { maxG: 3000, price: 160 },
    { maxG: 5000, price: 190 }
  ]
});
