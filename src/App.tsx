import { useState } from 'react';
import { RingConnector, DataDashboard } from './components';
import { ColmiRingService } from './lib/colmi-ring-service';

/**
 * Tela principal: conexão ou painel.
 *
 * Quedas de conexão são tratadas dentro do painel (reconexão automática);
 * só voltamos à tela de conexão quando o usuário desconecta.
 */
export default function App() {
  const [ringService, setRingService] = useState<ColmiRingService | null>(null);

  return (
    <div className="min-h-screen">
      {ringService ? (
        <DataDashboard ringService={ringService} onDisconnected={() => setRingService(null)} />
      ) : (
        <RingConnector onConnect={setRingService} />
      )}
    </div>
  );
}
