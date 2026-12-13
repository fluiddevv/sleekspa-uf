/* Client-side product definition. Keep in sync with products.json (the server's copy is what is actually charged).
   Price = basePrice + (buttons - baseButtons) * pricePerExtraButton */
window.PRODUCT = {
  key: 'towel',
  basePrice: 249,          // SEK, size S with 3 buttons
  baseButtons: 3,
  pricePerExtraButton: 10, // SEK per button above baseButtons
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
  priceFor(size) { return this.basePrice + this.extra(size); }
};
