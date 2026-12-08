import { Info } from 'lucide-react';
import type { RingInfo } from '../lib/colmi-ring-service';
import type { Capability } from '../lib/ring-models';

interface RingInfoCardProps {
  info: RingInfo | null;
}

const capabilityText: Record<Capability, string> = {
  yes: 'Sim',
  no: 'Não',
  unknown: 'Não confirmado',
};

/**
 * Mostra o modelo identificado, firmware, hardware e recursos esperados do anel.
 */
export function RingInfoCard({ info }: RingInfoCardProps) {
  if (!info) return null;
  const model = info.model;

  const rows: Array<[string, string]> = [
    ['Nome Bluetooth', info.name || '—'],
    ['Modelo', model ? model.label : 'Não identificado'],
    ['Firmware', info.firmware ?? 'Não informado pelo anel'],
    ['Hardware', info.hardware ?? 'Não informado pelo anel'],
    ['Canal de histórico (sono, SpO₂)', info.hasBigData ? 'Disponível' : 'Não encontrado'],
  ];
  if (model) {
    rows.push(
      ['Sensor de temperatura', capabilityText[model.temperature]],
      ['Toque / gestos', capabilityText[model.touch]],
      ['Acelerômetro', model.accelerometerHz ? `~${model.accelerometerHz} Hz` : 'Não confirmado'],
    );
  }

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md border border-gray-200 dark:border-gray-700 p-6">
      <div className="flex items-center gap-2 mb-4">
        <Info className="h-5 w-5 text-blue-600 dark:text-blue-400" />
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Sobre o anel</h3>
      </div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 border-b border-gray-100 dark:border-gray-700 py-1">
            <dt className="text-gray-600 dark:text-gray-300">{label}</dt>
            <dd className="font-medium text-gray-900 dark:text-white text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {model?.notes && (
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{model.notes}</p>
      )}
      {!model && (
        <p className="mt-3 text-xs text-yellow-700 dark:text-yellow-300">
          O nome deste anel não corresponde a nenhum modelo Colmi conhecido. As funções básicas podem
          funcionar, mas não há garantia.
        </p>
      )}
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        Recursos por modelo segundo projetos abertos (ha-colmi-ble, PulseLoop); ainda não validados neste app.
      </p>
    </div>
  );
}
