import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { MESSAGES, type Lang, type MessageKey } from './messages';

export type { Lang, MessageKey };
export const LANGS: Array<{ id: Lang; label: string; locale: string }> = [
  { id: 'pt-BR', label: 'Português', locale: 'pt-BR' },
  { id: 'en', label: 'English', locale: 'en-US' },
  { id: 'es', label: 'Español', locale: 'es' },
];

const STORAGE_KEY = 'ringlab-lang';

export function detectLang(): Lang {
  const q = new URLSearchParams(location.search).get('lang');
  const stored = (() => { try { return localStorage.getItem(STORAGE_KEY); } catch { return null; } })();
  for (const c of [q, stored, ...navigator.languages]) {
    if (!c) continue;
    const l = c.toLowerCase();
    if (l.startsWith('pt')) return 'pt-BR';
    if (l.startsWith('es')) return 'es';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}

export type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

interface I18n { lang: Lang; locale: string; t: T; setLang: (l: Lang) => void }

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<I18n>(() => {
    const dict = MESSAGES[lang];
    const t: T = (key, vars) => {
      let s = dict[key] ?? MESSAGES.en[key] ?? key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
      return s;
    };
    return {
      lang,
      locale: LANGS.find((l) => l.id === lang)!.locale,
      t,
      setLang: (l) => {
        setLangState(l);
        try { localStorage.setItem(STORAGE_KEY, l); } catch { /* ignora */ }
      },
    };
  }, [lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('I18nProvider ausente');
  return v;
}
