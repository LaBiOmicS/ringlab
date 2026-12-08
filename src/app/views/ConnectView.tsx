import { Bluetooth, FlaskConical, ListFilter, ShieldCheck } from 'lucide-react';
import { RING_MODELS } from '../../lib/ring-models';
import { useI18n } from '../i18n';
import { Badge, Button, Callout, Panel, Table } from '../ui';

export function ConnectView({ busy, onConnect, onSimulator }: {
  busy: boolean;
  onConnect: (showAll: boolean) => void;
  onSimulator: () => void;
}) {
  const { t } = useI18n();
  const supported = typeof navigator !== 'undefined' && !!navigator.bluetooth;
  const yn = (v: 'yes' | 'no' | 'unknown') =>
    v === 'yes' ? <Badge tone="ok">{t('common.yes')}</Badge> : v === 'no' ? <Badge>{t('common.no')}</Badge> : <Badge tone="warn">?</Badge>;

  return (
    <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-[1.1fr_1fr]">
      <Panel title={t('connect.title')} subtitle={t('connect.subtitle')}>
        <div className="space-y-4">
          {!supported && (
            <Callout tone="bad" title={t('connect.unsupported.title')}>{t('connect.unsupported.body')}</Callout>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<Bluetooth size={15} />} disabled={!supported || busy} onClick={() => onConnect(false)}>
              {busy ? t('connect.connecting') : t('connect.button')}
            </Button>
            <Button icon={<ListFilter size={15} />} disabled={!supported || busy} onClick={() => onConnect(true)}>
              {t('connect.showAll')}
            </Button>
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-[13px] text-muted">
            <li>{t('connect.tip1')}</li>
            <li>{t('connect.tip2')}</li>
            <li>{t('connect.tip3')}</li>
          </ol>
          <div className="rounded-lg border border-dashed border-line-strong p-3">
            <div className="mb-1 flex items-center gap-2 text-[13px] font-medium"><FlaskConical size={14} className="text-warn" /> {t('connect.sim.title')}</div>
            <p className="mb-2 text-xs text-muted">{t('connect.sim.body')}</p>
            <Button size="sm" disabled={busy} onClick={onSimulator}>{t('connect.sim.button')}</Button>
          </div>
          <p className="flex items-start gap-2 text-xs text-faint">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" /> {t('connect.privacy')}
          </p>
        </div>
      </Panel>
      <Panel title={t('connect.models.title')} subtitle={t('connect.models.subtitle')} bodyClassName="p-2">
        <Table
          head={[t('connect.models.model'), t('connect.models.temp'), t('connect.models.touch')]}
          numericFrom={9}
          rows={RING_MODELS.map((m) => [
            <span key="l"><span className="font-medium">{m.label}</span><span className="num ml-2 text-[11px] text-faint">{m.namePrefixes.join(' · ')}</span></span>,
            yn(m.temperature),
            yn(m.touch),
          ])}
        />
        <p className="px-2 pt-2 text-[11px] text-faint">{t('connect.models.note')}</p>
      </Panel>
    </div>
  );
}
