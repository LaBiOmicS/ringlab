import { AlertTriangle, CheckCircle, Loader2 } from 'lucide-react';
import type { RingConnectionState } from '../lib/colmi-ring-service';
import { SUPPORTED_MODELS_TEXT } from '../lib/ring-models';

interface ConnectionStatusCardProps {
  isConnected: boolean;
  connectionState: RingConnectionState;
  lastSeen?: Date;
  onReconnect?: () => void;
}

/**
 * Estado da conexão com o anel. Aparece quando a conexão cai ou está sendo refeita.
 * O Web Bluetooth não informa a intensidade do sinal de um aparelho conectado,
 * por isso o cartão não mostra barras de sinal.
 */
export function ConnectionStatusCard({
  isConnected,
  connectionState,
  lastSeen,
  onReconnect,
}: ConnectionStatusCardProps) {
  const icon =
    connectionState === 'connected' ? <CheckCircle className="h-6 w-6 text-green-600" />
    : connectionState === 'reconnecting' ? <Loader2 className="h-6 w-6 text-blue-600 animate-spin" />
    : <AlertTriangle className="h-6 w-6 text-red-600" />;

  const message =
    connectionState === 'connected' ? 'Conectado'
    : connectionState === 'reconnecting' ? 'Reconectando… (quedas são normais com estes anéis)'
    : 'Desconectado. Aproxime o anel e toque em Reconectar.';

  const color =
    connectionState === 'connected' ? 'border-green-200 bg-green-50 dark:bg-green-900/20'
    : connectionState === 'reconnecting' ? 'border-blue-200 bg-blue-50 dark:bg-blue-900/20'
    : 'border-red-200 bg-red-50 dark:bg-red-900/20';

  return (
    <div className={`rounded-xl border-2 p-6 transition-all duration-200 ${color}`}>
      <div className="flex items-center gap-3 mb-4">
        {icon}
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Conexão</h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">{message}</p>
        </div>
      </div>

      <div className="space-y-2 text-sm">
        {lastSeen && !isConnected && (
          <div className="flex justify-between">
            <span className="text-gray-600 dark:text-gray-300">Conexão perdida às:</span>
            <span className="font-medium text-gray-900 dark:text-white">
              {lastSeen.toLocaleTimeString('pt-BR')}
            </span>
          </div>
        )}

        {connectionState === 'disconnected' && onReconnect && (
          <button
            onClick={onReconnect}
            className="w-full mt-3 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
          >
            Reconectar
          </button>
        )}

        {connectionState === 'disconnected' && (
          <p className="text-xs text-gray-600 dark:text-gray-300">
            Se não reconectar, verifique se o anel não está conectado ao celular (app QRing) e se tem bateria.
          </p>
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-600">
        <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">
          <span>Modelos: {SUPPORTED_MODELS_TEXT}</span>
          <span>Alcance: ~1 m</span>
        </div>
      </div>
    </div>
  );
}
