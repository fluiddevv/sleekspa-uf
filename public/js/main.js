/* Page behaviour: language switch, sticky nav, scroll reveal, smooth anchors. Needs i18n.js first. */
function setLang(lang) {
  const d = I18N[lang] || I18N.sv;
  document.documentElement.lang = lang;
  document.title = d.title;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = d[el.dataset.i18n]; });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = d[el.dataset.i18nPh] || ''; });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = d[el.dataset.i18nHtml]; });
  document.querySelectorAll('.lang-switch button').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
  try { localStorage.setItem('sleekspa-lang', lang); } catch (e) {}
}
document.querySelectorAll('.lang-switch button').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
let startLang = 'sv';
try { startLang = localStorage.getItem('sleekspa-lang') || 'sv'; } catch (e) {}
setLang(startLang);

const nav = document.getElementById('nav');
const onScrollNav = () => nav.classList.toggle('scrolled', window.scrollY > 60);
window.addEventListener('scroll', onScrollNav); onScrollNav();

const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); }), { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach(el => io.observe(el));

document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
  const t = document.querySelector(a.getAttribute('href'));
  if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); }
}));
