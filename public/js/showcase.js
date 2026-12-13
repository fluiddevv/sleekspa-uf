/* Product showcase: browse the towel in its colors (arrows, thumbnails, swatches, swipe, keyboard) and add the selected color to the cart. */
(function () {
  const P = window.PRODUCT, C = P.colors;
  const $ = id => document.getElementById(id);
  const was = (size, n) => n * P.priceFor(size, 1); // normal price: n single towels
  const priceHtml = (size, n) => n > 1 ? '<s class="was">' + was(size, n) + ' kr</s> ' + P.priceFor(size, n) + ' kr' : P.priceFor(size, n) + ' kr';
  const t = k => (I18N[document.documentElement.lang] || I18N.sv)[k];
  let idx = 0, sz = 0, pack = 1;

  C.forEach(c => { new Image().src = c.image; }); // preload so switching is instant

  $('pvSwatches').innerHTML = C.map((c, i) => '<button type="button" class="pv-swatch" role="radio" data-i="' + i + '" style="--sw:' + c.hex + '"></button>').join('');
  $('pvThumbs').innerHTML = C.map((c, i) => '<button type="button" class="pv-thumb" data-i="' + i + '"><img src="' + c.image + '" alt="" loading="lazy"></button>').join('');

  function labels() {
    const c = C[idx], name = t('color_' + c.key);
    $('pvName').textContent = t('prod_towel');
    $('pvColor').textContent = name;
    $('pvImg').alt = t('prod_towel') + ' – ' + name;
    $('pvPrice').innerHTML = (pack > 1 ? '<s class="was">' + was(P.sizes[sz], pack) + '</s> ' : '') + P.priceFor(P.sizes[sz], pack);
    renderPacks();
    renderSizes();
    $('pvNote').textContent = t('sz_note').replace('{base}', P.basePrice).replace('{n}', P.baseButtons).replace('{per}', P.pricePerExtraButton);
    document.querySelectorAll('.pv-swatch').forEach((b, i) => { b.setAttribute('aria-label', t('color_' + C[i].key)); });
    document.querySelectorAll('.pv-thumb').forEach((b, i) => { b.setAttribute('aria-label', t('color_' + C[i].key)); });
  }
  function renderPacks() {
    $('pvPacks').innerHTML = P.packs.map(n => {
      return '<button type="button" class="pv-size' + (n === pack ? ' on' : '') + '" role="radio" aria-checked="' + (n === pack) + '" data-n="' + n + '">' +
        '<span class="pv-size-main"><b>' + t('pack_' + n) + '</b>' + (n > 1 ? '<small>' + t('pack_save').replace('{n}', n * P.basePrice - P.priceFor(P.sizes[0], n)) + '</small>' : '') + '</span>' +
        '<span class="pv-size-price"><b>' + priceHtml(P.sizes[sz], n) + '</b></span></button>';
    }).join('');
  }
  function renderSizes() {
    $('pvSizes').innerHTML = P.sizes.map((s, i) => {
      const x = P.extra(s);
      return '<button type="button" class="pv-size' + (i === sz ? ' on' : '') + '" role="radio" aria-checked="' + (i === sz) + '" data-i="' + i + '">' +
        '<span class="pv-size-main"><b>' + s.label + '</b><small>' + t('sz_buttons').replace('{n}', s.buttons) + '</small></span>' +
        '<span class="pv-size-price"><b>' + (x ? '+' + x * pack + ' kr' : t('sz_base')) + '</b><small>' + priceHtml(s, pack) + '</small></span></button>';
    }).join('');
  }
  function show(i) {
    idx = (i + C.length) % C.length;
    const img = $('pvImg'); img.classList.add('fading');
    setTimeout(() => { img.src = C[idx].image; img.classList.remove('fading'); }, 160);
    document.querySelectorAll('.pv-swatch').forEach((b, k) => { b.classList.toggle('on', k === idx); b.setAttribute('aria-checked', k === idx); });
    document.querySelectorAll('.pv-thumb').forEach((b, k) => b.classList.toggle('on', k === idx));
    labels();
  }

  $('pvPrev').addEventListener('click', () => show(idx - 1));
  $('pvNext').addEventListener('click', () => show(idx + 1));
  for (const box of [$('pvSwatches'), $('pvThumbs')]) box.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) show(+b.dataset.i); });
  $('showcase').addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(idx - 1); else if (e.key === 'ArrowRight') show(idx + 1); });
  let x0 = null; // swipe on the photo
  $('pvStage').addEventListener('pointerdown', e => { x0 = e.clientX; });
  $('pvStage').addEventListener('pointerup', e => { if (x0 !== null && Math.abs(e.clientX - x0) > 45) show(idx + (e.clientX < x0 ? 1 : -1)); x0 = null; });
  $('pvPacks').addEventListener('click', e => { const b = e.target.closest('button[data-n]'); if (b) { pack = +b.dataset.n; labels(); } });
  $('pvSizes').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { sz = +b.dataset.i; labels(); } });
  $('pvAdd').addEventListener('click', () => window.SleekCart.add(C[idx], P.sizes[sz], pack));
  document.querySelectorAll('.lang-switch button').forEach(b => b.addEventListener('click', labels));

  $('pvImg').src = C[0].image; show(0);
})();
