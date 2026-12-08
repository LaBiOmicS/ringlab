import '@fontsource-variable/geist';
import './site.css';
import { LANGS, MESSAGES, type Lang } from './i18n';

const STORAGE_KEY = 'ringlab-lang';

/** Escolhe o idioma: ?lang= na URL, depois a escolha salva, depois o idioma do navegador. */
function pickLang(): Lang {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  const saved = localStorage.getItem(STORAGE_KEY);
  for (const candidate of [fromUrl, saved]) {
    if (candidate && (LANGS as readonly string[]).includes(candidate)) return candidate as Lang;
  }
  for (const nav of navigator.languages ?? [navigator.language]) {
    const l = nav.toLowerCase();
    if (l.startsWith('pt')) return 'pt-BR';
    if (l.startsWith('es')) return 'es';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}

function apply(lang: Lang): void {
  const dict = MESSAGES[lang];
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const value = dict[el.dataset.i18n!];
    if (value !== undefined) el.innerHTML = value; // textos próprios, não vêm do usuário
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((el) => {
    const [attr, key] = el.dataset.i18nAttr!.split(':');
    const value = dict[key];
    if (value !== undefined) el.setAttribute(attr, value);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang));
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const lang = btn.dataset.lang as Lang;
    localStorage.setItem(STORAGE_KEY, lang);
    const url = new URL(location.href);
    url.searchParams.set('lang', lang);
    history.replaceState(null, '', url);
    apply(lang);
  });
});

apply(pickLang());

// Revela as seções ao rolar.
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      }
    }
  },
  { threshold: 0.12 },
);
document.querySelectorAll('.section .container').forEach((el) => {
  el.classList.add('reveal');
  observer.observe(el);
});
