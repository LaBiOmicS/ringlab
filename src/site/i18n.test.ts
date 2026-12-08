import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGS, MESSAGES } from './i18n';

describe('traduções da página', () => {
  const enKeys = Object.keys(MESSAGES.en).sort();

  it.each(LANGS)('%s tem exatamente as mesmas chaves do inglês', (lang) => {
    expect(Object.keys(MESSAGES[lang]).sort()).toEqual(enKeys);
  });

  it('toda chave usada no index.html existe', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const used = [...html.matchAll(/data-i18n(?:-attr)?="(?:[^":]+:)?([^"]+)"/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(50);
    expect(used.filter((k) => !(k in MESSAGES.en))).toEqual([]);
  });

  it.each(LANGS)('%s não tem textos vazios', (lang) => {
    expect(Object.entries(MESSAGES[lang]).filter(([, v]) => !v.trim())).toEqual([]);
  });
});
