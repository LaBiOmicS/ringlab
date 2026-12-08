import { lazy, Suspense, useState } from 'react';
import { ConnectionError } from '../lib/ble/connection';
import { useDevices } from './hooks';
import { useI18n, type MessageKey } from './i18n';
import { Shell, useHashView } from './Shell';
import { Callout } from './ui';
import { ConnectView } from './views/ConnectView';
import { MonitorView } from './views/MonitorView';
import { SignalsView } from './views/SignalsView';
import { SessionsView } from './views/SessionsView';
import { CalibrationView } from './views/CalibrationView';
import { DeviceView } from './views/DeviceView';
import { AssistantView } from './views/AssistantView';

// Recharts é pesado: só carrega ao abrir o Histórico
const HistoryView = lazy(() => import('./views/HistoryView').then((m) => ({ default: m.HistoryView })));

export function App() {
  const { t } = useI18n();
  const { manager, active } = useDevices();
  const [view, setView] = useHashView();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async (mode: 'ring' | 'all' | 'sim') => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'sim') await manager.connectSimulator();
      else await manager.connect({ showAllDevices: mode === 'all' });
    } catch (e) {
      if (e instanceof ConnectionError) {
        if (e.code !== 'cancelled') setError(t(`connect.error.${e.code}` as MessageKey));
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const needsDevice = view === 'monitor' || view === 'signals' || view === 'calibration';
  let content;
  if (needsDevice && !active) {
    content = <ConnectView busy={busy} onConnect={(all) => void connect(all ? 'all' : 'ring')} onSimulator={() => void connect('sim')} />;
  } else {
    switch (view) {
      case 'monitor': content = <MonitorView key={active!.id} device={active!} />; break;
      case 'signals': content = <SignalsView key={active!.id} device={active!} />; break;
      case 'calibration': content = <CalibrationView key={active!.id} device={active!} />; break;
      case 'history': content = <HistoryView device={active} />; break;
      case 'sessions': content = <SessionsView />; break;
      case 'device': content = <DeviceView device={active} />; break;
      case 'assistant': content = <AssistantView />; break;
    }
  }

  return (
    <Shell view={view} setView={setView} onAddRing={() => void connect('ring')}>
      {error && <div className="mb-4"><Callout tone="bad">{error}</Callout></div>}
      <Suspense fallback={<p className="text-sm text-muted">{t('common.loading')}</p>}>{content}</Suspense>
    </Shell>
  );
}
