/* Client-side product definition. Keep in sync with products.json (the server's copy is what is actually charged).
   Price = basePrice + (buttons - baseButtons) * pricePerExtraButton */
window.PRODUCT = {
  key: 'towel',
  basePrice: 249,          // SEK, size S with 3 buttons
  baseButtons: 3,
  pricePerExtraButton: 10, // SEK per button above baseButtons
  packs: [1, 2, 4],           // towels per pack
  giftBase: 350,           // SEK: 1 towel (size S) in a gift box
  packBase: { 2: 449, 4: 799 }, // SEK for a pack at the base size (instead of n x basePrice)
  weightG: 400,            // grams per towel - placeholder
  colors: [
    { key: 'black', hex: '#1c1a19', image: 'assets/towel-black.jpg' },
    { key: 'white', hex: '#f1ede6', image: 'assets/towel-white.jpg' },
    { key: 'red',   hex: '#8e1523', image: 'assets/towel-red.jpg' }
  ],
  sizes: [
    { key: 's',   label: 'S',    buttons: 3 },
    { key: 'sm',  label: 'S–M',  buttons: 5 },
    { key: 'sl',  label: 'S–L',  buttons: 7 },
    { key: 'sxl', label: 'S–XL', buttons: 10 }
  ],
  extra(size) { return (size.buttons - this.baseButtons) * this.pricePerExtraButton; },
  packPrice(sizes, gift) { const n = sizes.length; return (gift ? this.giftBase : n === 1 ? this.basePrice : this.packBase[n]) + sizes.reduce((a, s) => a + this.extra(s), 0); }, // each towel in a pack has its own size
  priceFor(size, pack) { pack = pack || 1; return pack === 1 ? this.basePrice + this.extra(size) : this.packBase[pack] + pack * this.extra(size); }
};
