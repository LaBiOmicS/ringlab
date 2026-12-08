import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity, AudioWaveform, Battery, BatteryCharging, Bluetooth, BrainCircuit, CalendarClock,
  Crosshair, Cpu, FlaskConical, Moon, Plus, Sun, Users,
} from 'lucide-react';
import { useDevices, useRecorder, useStoredState, useTick } from './hooks';
import { useI18n, LANGS, type MessageKey, type Lang } from './i18n';
import { Badge, cx } from './ui';
import { fmtDuration } from './format';
import type { DeviceEntry } from '../lib/state/devices';

export type ViewId = 'monitor' | 'signals' | 'history' | 'sessions' | 'calibration' | 'device' | 'assistant';

export const NAV: Array<{ id: ViewId; icon: ReactNode; label: MessageKey; group: MessageKey }> = [
  { id: 'monitor', icon: <Activity size={16} />, label: 'nav.monitor', group: 'nav.group.acquire' },
  { id: 'signals', icon: <AudioWaveform size={16} />, label: 'nav.signals', group: 'nav.group.acquire' },
  { id: 'sessions', icon: <Users size={16} />, label: 'nav.sessions', group: 'nav.group.acquire' },
  { id: 'history', icon: <CalendarClock size={16} />, label: 'nav.history', group: 'nav.group.data' },
  { id: 'assistant', icon: <BrainCircuit size={16} />, label: 'nav.assistant', group: 'nav.group.data' },
  { id: 'calibration', icon: <Crosshair size={16} />, label: 'nav.calibration', group: 'nav.group.instrument' },
  { id: 'device', icon: <Cpu size={16} />, label: 'nav.device', group: 'nav.group.instrument' },
];

export function useHashView(): [ViewId, (v: ViewId) => void] {
  const read = (): ViewId => {
    const h = location.hash.replace(/^#\/?/, '') as ViewId;
    return NAV.some((n) => n.id === h) ? h : 'monitor';
  };
  const [view, setView] = useState<ViewId>(read);
  useEffect(() => {
    const on = () => setView(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [view, (v) => { location.hash = `/${v}`; }];
}

export function useTheme(): ['dark' | 'light', () => void] {
  const [theme, setTheme] = useStoredState<'dark' | 'light'>('ringlab-theme',
    window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
  }, [theme]);
  return [theme, () => setTheme(theme === 'dark' ? 'light' : 'dark')];
}

function StateDot({ state }: { state: DeviceEntry['state'] }) {
  const color = state === 'connected' ? 'bg-ok' : state === 'reconnecting' ? 'bg-warn' : 'bg-bad';
  return <span className={cx('inline-block h-2 w-2 rounded-full', color, state === 'reconnecting' && 'rec-dot')} />;
}

function DeviceChip({ d, active, onClick }: { d: DeviceEntry; active: boolean; onClick: () => void }) {
  const { t } = useI18n();
  const b = d.battery;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'flex h-9 items-center gap-2 rounded-lg border px-2.5 text-xs transition-colors',
        active ? 'border-accent/60 bg-accent/10 text-fg' : 'border-line-strong bg-panel-2 text-muted hover:text-fg',
      )}
      title={t(`conn.${d.state}` as MessageKey)}
    >
      <StateDot state={d.state} />
      <span className="font-medium">{d.info.name || d.id.slice(0, 8)}</span>
      {d.simulated && <Badge tone="warn">{t('common.simulated')}</Badge>}
      {b && (
        <span className="num flex items-center gap-1 text-muted">
          {b.charging ? <BatteryCharging size={13} /> : <Battery size={13} />}
          {b.level}%
        </span>
      )}
    </button>
  );
}

function RecordingIndicator() {
  const rec = useRecorder();
  const now = useTick(1000);
  const { t } = useI18n();
  const s = rec.current();
  if (!s || s.endedAt !== null) return null;
  return (
    <a href="#/sessions" className="flex h-9 items-center gap-2 rounded-lg border border-bad/40 bg-bad/10 px-2.5 text-xs font-medium text-bad">
      <span className="rec-dot inline-block h-2 w-2 rounded-full bg-bad" />
      {t('rec.recording')} <span className="num">{fmtDuration((now - s.startedAt) / 1000)}</span>
    </a>
  );
}

export function Shell({ view, setView, onAddRing, children }: {
  view: ViewId;
  setView: (v: ViewId) => void;
  onAddRing: () => void;
  children: ReactNode;
}) {
  const { t, lang, setLang } = useI18n();
  const { manager, devices, active } = useDevices();
  const [theme, toggleTheme] = useTheme();
  const groups = Array.from(new Set(NAV.map((n) => n.group)));

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-panel focus:px-3 focus:py-2">
        {t('common.skip')}
      </a>
      {/* Navegação lateral */}
      <nav aria-label={t('nav.aria')} className="flex shrink-0 flex-col border-b border-line bg-panel md:h-full md:w-56 md:border-b-0 md:border-r">
        <a href="../" className="flex items-center gap-2.5 px-4 py-3.5">
          <img src="../ringlab.svg" alt="" className="h-7 w-7" />
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight">RingLab</div>
            <div className="text-[10px] uppercase tracking-[0.14em] text-faint">{t('app.tagline')}</div>
          </div>
        </a>
        <div className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:overflow-y-auto md:pb-0">
          {groups.map((g) => (
            <div key={g} className="contents md:mb-3 md:block">
              <div className="hidden px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint md:block">{t(g)}</div>
              {NAV.filter((n) => n.group === g).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setView(n.id)}
                  aria-current={view === n.id ? 'page' : undefined}
                  className={cx(
                    'flex h-8 w-auto shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors md:w-full md:gap-2.5 md:px-2',
                    view === n.id ? 'bg-accent/12 font-medium text-fg ring-1 ring-accent/30' : 'text-muted hover:bg-panel-2 hover:text-fg',
                  )}
                >
                  <span className={view === n.id ? 'text-accent' : ''}>{n.icon}</span>
                  {t(n.label)}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="hidden border-t border-line p-3 md:block">
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="lang">{t('common.language')}</label>
            <select
              id="lang"
              value={lang}
              onChange={(e) => setLang(e.target.value as Lang)}
              className="h-8 flex-1 rounded-md border border-line-strong bg-panel-2 px-2 text-xs text-fg"
            >
              {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-line-strong bg-panel-2 text-muted hover:text-fg"
              aria-label={t(theme === 'dark' ? 'common.lightTheme' : 'common.darkTheme')}
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
          <p className="mt-3 text-[10.5px] leading-snug text-faint">
            {t('app.disclaimer')}
            <br />
            <span className="num">v{__APP_VERSION__}</span>
          </p>
        </div>
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Barra de aparelhos */}
        <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel/60 px-4 py-2 backdrop-blur">
          <h1 className="mr-auto text-[15px] font-semibold tracking-tight">{t(NAV.find((n) => n.id === view)!.label)}</h1>
          <RecordingIndicator />
          {devices.map((d) => (
            <DeviceChip key={d.id} d={d} active={active?.id === d.id} onClick={() => manager.setActive(d.id)} />
          ))}
          <button
            type="button"
            onClick={onAddRing}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-2.5 text-xs text-muted hover:border-accent hover:text-fg"
          >
            {devices.length === 0 ? <Bluetooth size={14} /> : <Plus size={14} />}
            {devices.length === 0 ? t('connect.button') : t('connect.addRing')}
          </button>
        </header>
        <main id="main" className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
          {children}
        </main>
      </div>
    </div>
  );
}
