/* Client-side product definition. Edit price/weight/colors here AND in products.json (the server's copy is what is actually charged). */
window.PRODUCT = {
  key: 'towel',
  price: 0,        // SEK - placeholder until real pricing
  weightG: 400,    // grams per towel - placeholder
  colors: [
    { key: 'black', id: 'towel-black', hex: '#1c1a19', image: 'assets/towel-black.jpg' },
    { key: 'white', id: 'towel-white', hex: '#f1ede6', image: 'assets/towel-white.jpg' },
    { key: 'red',   id: 'towel-red',   hex: '#8e1523', image: 'assets/towel-red.jpg' }
  ]
};
