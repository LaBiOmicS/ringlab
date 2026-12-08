import { useEffect, useState } from 'react';
import { Bluetooth, Loader2, AlertCircle } from 'lucide-react';
import { ColmiRingService, RingConnectionError } from '../lib/colmi-ring-service';
import { RingConnectorProps, ConnectionError } from '../lib/types';
import { SUPPORTED_MODELS_TEXT } from '../lib/ring-models';

type Status = 'idle' | 'connecting' | 'error';

/** Converte o erro de conexão em mensagem para o usuário. */
function describeError(err: unknown): ConnectionError | null {
  if (err instanceof RingConnectionError) {
    switch (err.code) {
      case 'cancelled':
        // Fechar o seletor não é erro.
        return null;
      case 'unsupported-browser':
        return {
          message: 'Este navegador não tem Web Bluetooth',
          troubleshooting: 'Use Chrome, Edge ou Opera no computador ou no Android.',
        };
      case 'not-qring':
        return {
          message: 'Este anel não usa o protocolo QRing',
          troubleshooting:
            'O app suporta anéis Colmi que funcionam com o app QRing. Anéis vendidos com o app SmartHealth ou Da Rings usam outro protocolo.',
        };
      case 'gatt-failed':
        return {
          message: 'Não foi possível conectar ao anel',
          troubleshooting:
            'O anel só conecta a um aparelho por vez: desligue o Bluetooth do celular que usa o app QRing, aproxime o anel e tente de novo.',
        };
    }
  }
  return {
    message: 'Erro inesperado na conexão',
    troubleshooting: err instanceof Error ? err.message : 'Tente novamente ou reinicie o navegador.',
  };
}

/**
 * Tela de pareamento com o anel Colmi.
 */
export function RingConnector({ onConnect }: RingConnectorProps) {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<ConnectionError | null>(null);
  const [isSupported, setIsSupported] = useState<boolean>(true);

  useEffect(() => {
    if (!navigator.bluetooth) {
      setIsSupported(false);
      setError(describeError(new RingConnectionError('unsupported-browser', '')));
    }
  }, []);

  const handleConnect = async (showAllDevices = false) => {
    if (!isSupported) return;
    setStatus('connecting');
    setError(null);

    const ringService = new ColmiRingService();
    try {
      await ringService.connect({ showAllDevices });
      onConnect(ringService);
    } catch (err) {
      const described = describeError(err);
      setError(described);
      setStatus(described ? 'error' : 'idle');
    }
  };

  const busy = status === 'connecting';

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800 p-6">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-8 w-full max-w-md">
        <div className="text-center mb-8">
          <div className="mx-auto w-16 h-16 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center mb-4">
            {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <Bluetooth className="h-6 w-6" />}
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">RingLab</h1>
          <p className="text-gray-600 dark:text-gray-300">Conecte seu anel Colmi para ver os dados de saúde</p>
        </div>

        <button
          onClick={() => handleConnect(false)}
          disabled={!isSupported || busy}
          className={`w-full py-3 px-6 rounded-lg font-medium transition-all duration-200 ${
            !isSupported || busy
              ? 'bg-gray-300 dark:bg-gray-600 text-gray-500 dark:text-gray-400 cursor-not-allowed'
              : 'bg-blue-600 hover:bg-blue-700 text-white shadow-lg hover:shadow-xl'
          }`}
        >
          <span className="flex items-center justify-center gap-2">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Bluetooth className="h-5 w-5" />}
            {busy ? 'Conectando…' : status === 'error' ? 'Tentar de novo' : 'Conectar anel'}
          </span>
        </button>

        {isSupported && (
          <button
            onClick={() => handleConnect(true)}
            disabled={busy}
            className="w-full mt-3 text-sm text-blue-700 dark:text-blue-300 hover:underline disabled:opacity-50"
          >
            Seu anel não aparece na lista? Mostrar todos os aparelhos Bluetooth
          </button>
        )}

        {busy && (
          <div className="mt-4 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
            <p className="text-sm text-blue-700 dark:text-blue-300 text-center">
              Escolha o anel na janela do navegador…
            </p>
          </div>
        )}

        {error && (
          <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-200 dark:border-red-800">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-red-800 dark:text-red-200">{error.message}</p>
                {error.troubleshooting && (
                  <p className="text-sm text-red-600 dark:text-red-300 mt-1">{error.troubleshooting}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {!isSupported && (
          <div className="mt-6 p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-200 dark:border-yellow-800">
            <h3 className="text-sm font-medium text-yellow-800 dark:text-yellow-200 mb-2">Requisitos</h3>
            <ul className="text-sm text-yellow-700 dark:text-yellow-300 space-y-1">
              <li>• Chrome, Edge ou Opera (computador ou Android)</li>
              <li>• Não funciona no Firefox, no Safari nem no iPhone</li>
              <li>• Página aberta por HTTPS (ou localhost)</li>
            </ul>
          </div>
        )}

        {status !== 'connecting' && isSupported && (
          <div className="mt-6 p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
            <h3 className="text-sm font-medium text-gray-800 dark:text-gray-200 mb-2">Antes de conectar</h3>
            <ul className="text-sm text-gray-600 dark:text-gray-300 space-y-1">
              <li>
                • <strong>O anel conecta a um aparelho por vez.</strong> Desligue o Bluetooth do celular que usa
                o app QRing.
              </li>
              <li>• Carregue o anel e mantenha-o a menos de 1 m.</li>
              <li>• Quedas de conexão são normais; o app reconecta sozinho.</li>
              <li>• Modelos: {SUPPORTED_MODELS_TEXT} (anéis Colmi do app QRing).</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
