/* Product showcase: browse the towel in its colors (arrows, thumbnails, swatches, swipe, keyboard) and add the selected color to the cart. */
(function () {
  const P = window.PRODUCT, C = P.colors;
  const $ = id => document.getElementById(id);
  const wasOf = sizes => sizes.reduce((a, s) => a + P.priceFor(s, 1), 0); // normal price: the same towels bought one by one
  const priceHtml = sizes => sizes.length > 1 ? '<s class="was">' + wasOf(sizes) + ' kr</s> ' + P.packPrice(sizes) + ' kr' : P.packPrice(sizes) + ' kr';
  const same = (size, n) => Array.from({ length: n }, () => size);
  const t = k => (I18N[document.documentElement.lang] || I18N.sv)[k];
  let idx = 0, sz = 0, pack = 1, gift = false, multi = []; // multi = one { c: color index, s: size index } per towel when pack > 1
  const curSizes = () => pack === 1 ? [P.sizes[sz]] : multi.map(m => P.sizes[m.s]);

  C.forEach(c => { new Image().src = c.image; }); // preload so switching is instant

  $('pvSwatches').innerHTML = C.map((c, i) => '<button type="button" class="pv-swatch" role="radio" data-i="' + i + '" style="--sw:' + c.hex + '"></button>').join('');
  $('pvThumbs').innerHTML = C.map((c, i) => '<button type="button" class="pv-thumb" data-i="' + i + '"><img src="' + c.image + '" alt="" loading="lazy"></button>').join('');

  function labels() {
    $('pvGiftKicker').textContent = t('gift_kicker'); $('pvGiftTitle').textContent = t('gift_title'); $('pvGiftText').textContent = t('gift_text');
    const c = C[idx], name = t('color_' + c.key);
    $('pvName').textContent = t('prod_towel');
    $('pvColor').textContent = name;
    $('pvImg').alt = t('prod_towel') + ' – ' + name;
    const cs = curSizes();
    $('pvPrice').innerHTML = (pack > 1 ? '<s class="was">' + wasOf(cs) + '</s> ' : '') + P.packPrice(cs, gift);
    renderPacks();
    renderSizes();
    renderMulti();
    $('pvNote').textContent = t('sz_note').replace('{base}', P.basePrice).replace('{n}', P.baseButtons).replace('{per}', P.pricePerExtraButton);
    document.querySelectorAll('#pvSwatches .pv-swatch').forEach((b, i) => { b.setAttribute('aria-label', t('color_' + C[i].key)); });
    document.querySelectorAll('.pv-thumb').forEach((b, i) => { b.setAttribute('aria-label', t('color_' + C[i].key)); });
  }
  function renderPacks() {
    const cs = curSizes();
    const opts = [{ k: '1', n: 1 }, { k: 'gift', n: 1, g: true }, ...P.packs.filter(n => n > 1).map(n => ({ k: String(n), n }))];
    $('pvPacks').innerHTML = opts.map(o => {
      const on = o.g ? gift : (o.n === pack && !gift), n = o.n;
      const sub = o.g ? '<small>' + t('gift_sub') + '</small>' : n > 1 ? '<small>' + t('pack_save').replace('{n}', n * P.basePrice - P.priceFor(P.sizes[0], n)) + '</small>' : '';
      const price = o.g ? P.packPrice([cs[0]], true) + ' kr' : priceHtml(n === pack && !gift ? cs : same(cs[0], n));
      return '<button type="button" class="pv-size' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-n="' + o.k + '">' +
        '<span class="pv-size-main"><b>' + t(o.g ? 'pack_gift' : 'pack_' + n) + '</b>' + sub + '</span><span class="pv-size-price"><b>' + price + '</b></span></button>';
    }).join('');
  }
  function renderSizes() {
    $('pvSizes').innerHTML = P.sizes.map((s, i) => {
      const x = P.extra(s);
      return '<button type="button" class="pv-size' + (i === sz ? ' on' : '') + '" role="radio" aria-checked="' + (i === sz) + '" data-i="' + i + '">' +
        '<span class="pv-size-main"><b>' + s.label + '</b><small>' + t('sz_buttons').replace('{n}', s.buttons) + '</small></span>' +
        '<span class="pv-size-price"><b>' + (x ? '+' + x + ' kr' : t('sz_base')) + '</b><small>' + P.packPrice([s], gift) + ' kr</small></span></button>';
    }).join('');
  }
  function renderMulti() {
    const on = pack > 1;
    $('pvGift').hidden = !gift;
    $('pvMulti').hidden = !on; $('pvSizes').hidden = $('pvSizeTitle').hidden = on; $('pvNote').hidden = on || gift; $('pvSwatches').hidden = $('pvColorLine').hidden = on;
    if (!on) return;
    $('pvMulti').innerHTML = multi.map((m, k) => '<div class="pv-row" data-k="' + k + '"><div class="pv-row-head"><b>' + t('pack_towel') + ' ' + (k + 1) + '</b><span>' + esc(t('color_' + C[m.c].key)) + ' · ' + P.sizes[m.s].label + '</span></div>' +
      '<div class="pv-row-sw">' + C.map((c, i) => '<button type="button" class="pv-swatch sm' + (i === m.c ? ' on' : '') + '" data-c="' + i + '" style="--sw:' + c.hex + '" aria-label="' + esc(t('color_' + c.key)) + '"></button>').join('') + '</div>' +
      '<div class="pv-row-sizes">' + P.sizes.map((z, i) => '<button type="button" class="pv-chip' + (i === m.s ? ' on' : '') + '" data-s="' + i + '">' + z.label + (P.extra(z) ? '<small>+' + P.extra(z) + '</small>' : '') + '</button>').join('') + '</div></div>').join('');
  }
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function setPack(k) {
    gift = k === 'gift'; const n = gift ? 1 : +k; pack = n;
    if (n > 1) { while (multi.length < n) multi.push({ c: idx, s: sz }); multi.length = n; }
    labels();
  }
  function show(i) {
    idx = (i + C.length) % C.length;
    const img = $('pvImg'); img.classList.add('fading');
    setTimeout(() => { img.src = C[idx].image; img.classList.remove('fading'); }, 160);
    document.querySelectorAll('#pvSwatches .pv-swatch').forEach((b, k) => { b.classList.toggle('on', k === idx); b.setAttribute('aria-checked', k === idx); });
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
  $('pvPacks').addEventListener('click', e => { const b = e.target.closest('button[data-n]'); if (b) setPack(b.dataset.n); });
  $('pvMulti').addEventListener('click', e => {
    const row = e.target.closest('.pv-row'), b = e.target.closest('button'); if (!row || !b) return;
    const m = multi[+row.dataset.k];
    if (b.dataset.c != null) { m.c = +b.dataset.c; show(m.c); } else if (b.dataset.s != null) { m.s = +b.dataset.s; labels(); }
  });
  $('pvSizes').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { sz = +b.dataset.i; labels(); } });
  $('pvAdd').addEventListener('click', () => window.SleekCart.add(pack === 1 ? [{ color: C[idx], size: P.sizes[sz] }] : multi.map(m => ({ color: C[m.c], size: P.sizes[m.s] })), pack, gift));
  document.querySelectorAll('.lang-switch button').forEach(b => b.addEventListener('click', labels));

  $('pvImg').src = C[0].image; show(0);
})();
