/**
 * Gemini Nano (Prompt API do Chrome, modelo local). Tudo roda no aparelho; nada é enviado.
 * A API só existe em versões recentes do Chrome desktop (em extensões desde o Chrome 138)
 * e exige hardware compatível. Sempre detectar antes de usar.
 */

export type NanoAvailability = 'unsupported' | 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface LMSession {
  promptStreaming(input: string, opts?: { signal?: AbortSignal }): ReadableStream<string> & AsyncIterable<string>;
  destroy(): void;
}
interface LMStatic {
  availability(opts?: unknown): Promise<Exclude<NanoAvailability, 'unsupported'>>;
  create(opts?: unknown): Promise<LMSession>;
}

function api(): LMStatic | null {
  const g = globalThis as unknown as { LanguageModel?: LMStatic };
  return g.LanguageModel ?? null;
}

const OUTPUT = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };

export async function nanoAvailability(): Promise<NanoAvailability> {
  const lm = api();
  if (!lm) return 'unsupported';
  try {
    return await lm.availability(OUTPUT);
  } catch {
    try { return await lm.availability(); } catch { return 'unavailable'; }
  }
}

export const SYSTEM_PROMPT = [
  'You are the data assistant of RingLab, a research tool that reads a consumer smart ring.',
  'You only describe and explain the numbers you are given. You never diagnose, never give medical advice,',
  'and you remind the user that the ring is not a medical device when health is discussed.',
  'Point out data-quality limits (sampling rate, missing data, firmware-computed values) when relevant.',
  'Be concise: short paragraphs or bullet points.',
].join(' ');

export async function createNanoSession(onProgress?: (fraction: number) => void): Promise<LMSession> {
  const lm = api();
  if (!lm) throw new Error('Prompt API indisponível');
  const base = {
    initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => onProgress?.((e as unknown as { loaded: number }).loaded));
    },
  };
  try {
    return await lm.create({ ...base, ...OUTPUT });
  } catch {
    return await lm.create(base);
  }
}
