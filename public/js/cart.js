/* Cart + checkout with automatic shipping (Sweden only, SEK). Rates come from shipping-config.js. */
(function () {
  const SC = window.ShippingCore;
  const KEY = 'sleekspa-cart';
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) {}
  const okTowel = w => w && window.PRODUCT.colors.some(c => c.key === w.color) && window.PRODUCT.sizes.some(s => s.key === w.size);
  cart.forEach(i => { i.pack = i.pack || 1; i.gift = !!i.gift; if (!Array.isArray(i.towels)) i.towels = Array.from({ length: i.pack }, () => ({ color: i.color, size: i.size })); });
  cart = cart.filter(i => window.PRODUCT.packs.includes(i.pack) && i.towels.length === i.pack && i.towels.every(okTowel)); // drop items from older versions of the shop
  const $ = id => document.getElementById(id);
  const drawer = $('cartDrawer'), overlay = $('cartOverlay');
  const t = (k, p) => { let s = (I18N[document.documentElement.lang] || I18N.sv)[k] || k; for (const x in (p || {})) s = s.replace('{' + x + '}', p[x]); return s; };
  const esc = x => String(x).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const kr = n => n + ' kr';
  const sizeByKey = k => window.PRODUCT.sizes.find(s => s.key === k);
  const itemName = i => {
    if (i.pack === 1) { const w = i.towels[0], z = sizeByKey(w.size); return t('prod_towel') + ' – ' + t('color_' + w.color) + ', ' + z.label + ' (' + t('sz_buttons', { n: z.buttons }) + ')' + (i.gift ? ' – ' + t('pack_gift') : ''); }
    return t('prod_towel') + ' – ' + t('pack_' + i.pack) + ': ' + i.towels.map(w => t('color_' + w.color) + ' ' + sizeByKey(w.size).label).join(', ');
  };
  const towelsPayload = i => i.towels.map(w => ({ color: w.color, size: w.size }));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} };
  const itemsTotal = () => cart.reduce((a, i) => a + i.qty * i.price, 0);
  const itemsWeight = () => cart.reduce((a, i) => a + i.qty * i.pack * (window.PRODUCT.weightG || SC.config.defaultItemWeightG), 0); // from the current product weight, never a stale value saved in the cart
  const co = { method: null, postal: null };
  let coupon = null; // { code, discount } - preview only; the server recomputes the real discount when the order is created
  const discount = () => coupon ? Math.min(coupon.discount, Math.max(itemsTotal() - 1, 0)) : 0;
  const payable = () => itemsTotal() - discount();

  function open(v) { drawer.classList.toggle('open', v); overlay.classList.toggle('open', v); drawer.setAttribute('aria-hidden', !v); if (!v) showView('cart'); }
  function showView(v) { for (const n of ['cart', 'co', 'sw', 'done']) $(n + 'View').hidden = n !== v; if (v === 'co') renderCheckout(); }

  function render() {
    const n = cart.reduce((a, i) => a + i.qty, 0);
    $('cartCount').textContent = n;
    $('cartTotal').textContent = kr(itemsTotal());
    $('cartDiscountRow').hidden = !coupon; if (coupon) { $('cartDiscountLabel').textContent = t('coupon_code', { code: coupon.code }); $('cartDiscount').textContent = '−' + kr(discount()); }
    $('cartCheckout').disabled = !n;
    $('cartItems').innerHTML = n ? cart.map(i => '<div class="cart-item"><div class="cart-item-name">' + esc(itemName(i)) + '</div><div class="cart-item-price">' + kr(i.price * i.qty) + '</div>' +
      '<div class="cart-qty"><button type="button" data-act="dec" data-id="' + esc(i.id) + '">&minus;</button><span>' + i.qty + '</span><button type="button" data-act="inc" data-id="' + esc(i.id) + '">+</button></div>' +
      '<button type="button" class="cart-remove" data-act="rm" data-id="' + esc(i.id) + '">' + t('remove') + '</button></div>').join('')
      : '<p class="cart-empty">' + t('cart_empty') + '</p>';
    if (!cart.length && !$('coView').hidden) showView('cart');
    renderCheckout();
  }

  /* ---------- shipping (automatic, from the cart's weight) ---------- */
  const quote = () => (co.method === 'ship' && co.postal) ? SC.quote(itemsWeight()) : null;
  const shipCost = () => co.method === 'pickup' ? 0 : (quote() ? quote().price : null);
  const fmtG = g => g >= 1000 ? (g / 1000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',') + ' kg' : g + ' g';

  function renderCheckout() {
    if ($('coView').hidden) return;
    const contactOk = $('coName').value.trim().length > 1 && /^\S+@\S+\.\S+$/.test($('coEmail').value.trim()) && phoneOk($('coPhone').value);
    $('coDelivery').hidden = !contactOk;
    $('coShipBox').hidden = co.method !== 'ship';
    const q = quote(), hint = $('coPostalHint'), raw = $('coPostal').value;
    hint.className = 'co-hint';
    if (raw.replace(/[\s-]/g, '').length >= 5 && !co.postal) { hint.textContent = t('co_bad_postal'); hint.classList.add('err'); }
    else hint.textContent = co.postal ? '' : t('co_postal_hint');
    $('coQuote').hidden = !q; $('coAddress').hidden = !q;
    if (q) $('coQuote').innerHTML = '<span class="grow">' + esc(q.carrier) + ' ' + esc(q.service) + '<small>' + t('co_weight', { g: fmtG(q.totalWeightG) }) +
      (q.parcels > 1 ? ' · ' + t('co_parcels', { n: q.parcels }) : '') + '</small></span><b>' + kr(q.price) + '</b>';
    const sc = shipCost();
    $('coItems').textContent = kr(itemsTotal());
    $('coShipCost').textContent = sc === null ? '—' : (sc === 0 ? t('co_free') : kr(sc));
    $('coDiscountRow').hidden = !coupon; if (coupon) { $('coDiscountLabel').textContent = t('coupon_code', { code: coupon.code }); $('coDiscount').textContent = '−' + kr(discount()); }
    $('coTotal').textContent = kr(payable() + (sc || 0));
  }
  const phoneOk = v => { const d = v.replace(/[\s\-()]/g, ''); return /^\+?\d{7,15}$/.test(d); };

  $('coForm').addEventListener('input', e => {
    if (e.target.id === 'coPostal') {
      const p = SC.normalizePostal(e.target.value);
      co.postal = p;
    }
    $('coMsg').textContent = ''; renderCheckout();
  });
  $('coForm').addEventListener('change', e => {
    if (e.target.name === 'method') co.method = e.target.value;
    renderCheckout();
  });
  $('coPostal').addEventListener('blur', e => { if (co.postal) e.target.value = co.postal; });

  /* ---------- Swish payment (order is created and priced on the server) ---------- */
  let pending = null; // { reference, total, swish: { number, url } } - never contains the admin verification token
  const api = async (path, body) => {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'http_' + r.status);
    return j;
  };
  const apiError = e => { const k = 'api_' + e.message; const m = (I18N[document.documentElement.lang] || I18N.sv)[k]; return m || t('err_server'); };
  const fmtNumber = n => /^07\d{8}$/.test(n) ? n.replace(/(\d{3})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4') : n.replace(/(\d{3})(?=\d)/g, '$1 ').trim();

  $('coForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errs = [];
    const need = (id, ok, key) => { $(id).classList.toggle('bad', !ok); if (!ok) errs.push(t(key)); };
    need('coName', $('coName').value.trim().length > 1, 'err_name');
    need('coEmail', /^\S+@\S+\.\S+$/.test($('coEmail').value.trim()), 'err_email');
    need('coPhone', phoneOk($('coPhone').value), 'err_phone');
    if (!co.method) errs.push(t('err_method'));
    if (co.method === 'ship') {
      need('coPostal', !!co.postal, 'err_postal');
      need('coStreet', $('coStreet').value.trim().length > 2, 'err_street');
      need('coCity', $('coCity').value.trim().length > 1, 'err_city');
    }
    const msg = $('coMsg');
    if (errs.length) { msg.className = 'co-msg err'; msg.textContent = errs.join(' · '); return; }
    const btn = e.submitter || $('coForm').querySelector('button[type=submit]');
    btn.disabled = true; msg.className = 'co-msg'; msg.textContent = '';
    try {
      pending = await api('/api/orders/prepare', { lang: document.documentElement.lang,
        customer: { name: $('coName').value.trim(), email: $('coEmail').value.trim(), phone: $('coPhone').value.trim() },
        delivery: co.method === 'pickup' ? { method: 'pickup' } : { method: 'ship', postal_code: co.postal, street: $('coStreet').value.trim(), city: $('coCity').value.trim() },
        items: cart.map(i => ({ pack: i.pack, gift: i.gift || undefined, towels: towelsPayload(i), qty: i.qty })), coupon: coupon ? coupon.code : undefined });
      showSwish();
    } catch (x) { msg.className = 'co-msg err'; msg.textContent = apiError(x); }
    btn.disabled = false;
  });

  function showSwish() {
    $('swNumber').textContent = fmtNumber(pending.swish.number);
    $('swAmount').textContent = pending.total + ' SEK';
    $('swRef').textContent = pending.reference;
    $('swOpen').href = pending.swish.url;
    $('swMsg').textContent = '';
    const img = $('swQr'); img.hidden = true; $('swQrFail').hidden = true;
    img.onload = () => { img.hidden = false; }; img.onerror = () => { $('swQrFail').hidden = false; };
    img.src = '/api/orders/' + pending.reference + '/qr';
    showView('sw');
  }
  $('swDone').addEventListener('click', async () => {
    const btn = $('swDone'); btn.disabled = true; $('swMsg').className = 'co-msg'; $('swMsg').textContent = '';
    try {
      const r = await api('/api/orders/' + pending.reference + '/submit');
      $('doneRef').textContent = r.reference; $('doneAmount').textContent = r.total + ' SEK'; $('doneWarn').hidden = r.adminNotified !== false;
      cart = []; save(); render(); pending = null; showView('done');
    } catch (x) { $('swMsg').className = 'co-msg err'; $('swMsg').textContent = apiError(x); }
    btn.disabled = false;
  });
  $('swBack').addEventListener('click', () => showView('co'));
  $('swClose').addEventListener('click', () => open(false));
  $('doneClose').addEventListener('click', () => open(false));
  $('doneBtn').addEventListener('click', () => open(false));

  /* ---------- coupon / affiliate codes ---------- */
  const CKEY = 'sleekspa-coupon', cin = $('couponInput'), cmsg = $('couponMsg'), cbtn = $('couponApply');
  const saveCoupon = () => { try { coupon ? localStorage.setItem(CKEY, coupon.code) : localStorage.removeItem(CKEY); } catch (e) {} };
  function couponUi() {
    cin.readOnly = !!coupon; cbtn.textContent = t(coupon ? 'coupon_remove' : 'coupon_apply'); cbtn.dataset.mode = coupon ? 'remove' : 'apply';
    if (coupon) { cin.value = coupon.code; cmsg.className = 'coupon-msg ok'; cmsg.textContent = t('coupon_applied', { code: coupon.code }); }
  }
  async function checkCoupon(code, quiet) { // validates against the server using the current cart
    if (!cart.length) { coupon = null; saveCoupon(); render(); couponUi(); return; }
    cbtn.disabled = true;
    try {
      const r = await api('/api/coupons/validate', { code, items: cart.map(i => ({ pack: i.pack, gift: i.gift || undefined, towels: towelsPayload(i), qty: i.qty })) });
      coupon = { code: r.code, discount: r.discount }; saveCoupon();
    } catch (x) {
      const had = !!coupon; coupon = null; saveCoupon();
      if (!quiet || had) { cmsg.className = 'coupon-msg err'; cmsg.textContent = apiError(x); }
    }
    cbtn.disabled = false; render(); couponUi();
  }
  $('couponForm').addEventListener('submit', e => {
    e.preventDefault();
    if (coupon) { coupon = null; saveCoupon(); cin.value = ''; cmsg.textContent = ''; render(); couponUi(); return; }
    const v = cin.value.trim(); if (!v) return; cmsg.className = 'coupon-msg'; cmsg.textContent = ''; checkCoupon(v);
  });
  // affiliate links: https://yoursite/?ref=CODE (or ?coupon=CODE) remembers the code and applies it at the cart
  try {
    const q = new URLSearchParams(location.search), ref = q.get('ref') || q.get('coupon');
    if (ref) localStorage.setItem(CKEY, ref.slice(0, 40));
  } catch (e) {}
  const refreshCoupon = () => { let c = coupon ? coupon.code : null; try { c = c || localStorage.getItem(CKEY); } catch (e) {} if (c) checkCoupon(c, true); };

  /* ---------- cart wiring ---------- */
  window.SleekCart = { add(list, pack, gift) { // list = [{ color, size }] (entries of PRODUCT.colors / PRODUCT.sizes), one per towel in the pack
    const P = window.PRODUCT; pack = pack || 1; gift = !!gift;
    const towels = list.map(w => ({ color: w.color.key, size: w.size.key })), key = towels.map(w => w.color + '.' + w.size).sort().join('+');
    const id = P.key + '-p' + pack + '-' + key + (gift ? '-gift' : ''), ex = cart.find(i => i.id === id);
    if (ex) ex.qty++; else cart.push({ id, pack, gift, towels, price: P.packPrice(list.map(w => w.size), gift), weight: P.weightG * pack, qty: 1 });
    save(); render(); open(true); refreshCoupon();
  } };
  $('cartItems').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const i = cart.find(x => x.id === b.dataset.id); if (!i) return;
    if (b.dataset.act === 'inc') i.qty++; else if (b.dataset.act === 'dec') i.qty--; else i.qty = 0;
    cart = cart.filter(x => x.qty > 0); save(); render(); refreshCoupon();
  });
  $('cartCheckout').addEventListener('click', () => showView('co'));
  $('coBack').addEventListener('click', () => showView('cart'));
  $('cartOpen').addEventListener('click', () => open(true));
  $('cartClose').addEventListener('click', () => open(false));
  $('coClose').addEventListener('click', () => open(false));
  overlay.addEventListener('click', () => open(false));
  addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
  document.querySelectorAll('.lang-switch button').forEach(b => b.addEventListener('click', () => { render(); couponUi(); }));
  render();
  try { const saved = localStorage.getItem(CKEY); if (saved) { cin.value = saved; if (cart.length) checkCoupon(saved, true); } } catch (e) {}
})();
