/**
 * Catálogo de anéis Colmi com protocolo QRing.
 *
 * Fontes (consultadas em 2026-12-08):
 * - ha-colmi-ble (MIT): tabela de sensores por modelo e padrões de nome anunciado.
 * - PulseLoopiOS (CC-BY-4.0): catálogo QRing, padrão `R11C?_XXXX`, Ring 2 Pro.
 * - colmi_r02_client (MIT): compatibilidade R02/R06/R10.
 *
 * "unknown" significa que as fontes não confirmam o recurso para o modelo.
 * Nada aqui foi validado num anel real por este projeto ainda.
 */

export type Capability = 'yes' | 'no' | 'unknown';

export interface RingModel {
  /** Identificador curto, ex.: "R10" */
  id: string;
  /** Nome para exibição */
  label: string;
  /** Prefixos do nome anunciado via Bluetooth (filtro do seletor) */
  namePrefixes: string[];
  /** Sensor de temperatura da pele */
  temperature: Capability;
  /** Superfície de toque (gestos de tocar/deslizar) */
  touch: Capability;
  /** Taxa aproximada do acelerômetro no firmware de fábrica, em Hz */
  accelerometerHz: number | null;
  /** Observações para o usuário */
  notes?: string;
}

export const RING_MODELS: RingModel[] = [
  { id: 'R02', label: 'Colmi R02', namePrefixes: ['R02_'], temperature: 'no', touch: 'no', accelerometerHz: 1 },
  { id: 'R03', label: 'Colmi R03', namePrefixes: ['R03_'], temperature: 'no', touch: 'no', accelerometerHz: 1 },
  { id: 'R06', label: 'Colmi R06', namePrefixes: ['R06_'], temperature: 'no', touch: 'no', accelerometerHz: 1,
    notes: 'Maior resistência à água.' },
  { id: 'R07', label: 'Colmi R07', namePrefixes: ['R07_'], temperature: 'unknown', touch: 'unknown', accelerometerHz: null },
  { id: 'R08', label: 'Colmi R08', namePrefixes: ['R08_'], temperature: 'yes', touch: 'yes', accelerometerHz: 25 },
  { id: 'R09', label: 'Colmi R09', namePrefixes: ['R09_'], temperature: 'yes', touch: 'no', accelerometerHz: 25 },
  { id: 'R10', label: 'Colmi R10', namePrefixes: ['R10_'], temperature: 'unknown', touch: 'no', accelerometerHz: 25,
    notes: 'Descrito como semelhante ao R09; temperatura não confirmada.' },
  { id: 'R11', label: 'Colmi R11', namePrefixes: ['R11_', 'R11C_'], temperature: 'unknown', touch: 'unknown', accelerometerHz: null,
    notes: 'A versão vendida com o app Da Rings usa outro protocolo e não é suportada.' },
  { id: 'R12', label: 'Colmi R12', namePrefixes: ['R12_'], temperature: 'unknown', touch: 'unknown', accelerometerHz: 25 },
  { id: 'RING2PRO', label: 'Colmi Ring 2 Pro', namePrefixes: ['COLMI Ring 2 Pro'], temperature: 'yes', touch: 'unknown', accelerometerHz: null,
    notes: 'Temperatura, HRV e estresse sob demanda.' },
];

/** Prefixos usados no seletor de dispositivos do navegador. */
export const ALL_NAME_PREFIXES: string[] = RING_MODELS.flatMap((m) => m.namePrefixes);

/**
 * Identifica o modelo pelo nome anunciado (ex.: "R10_1A2B").
 * Retorna null se o nome não corresponder a nenhum modelo conhecido.
 */
export function detectModel(advertisedName: string | undefined | null): RingModel | null {
  if (!advertisedName) return null;
  const name = advertisedName.trim();
  for (const model of RING_MODELS) {
    for (const prefix of model.namePrefixes) {
      if (name.toUpperCase().startsWith(prefix.toUpperCase())) return model;
    }
  }
  return null;
}

/** Lista curta dos modelos suportados, para textos da interface. */
export const SUPPORTED_MODELS_TEXT = RING_MODELS.map((m) => m.id === 'RING2PRO' ? 'Ring 2 Pro' : m.id).join(', ');
