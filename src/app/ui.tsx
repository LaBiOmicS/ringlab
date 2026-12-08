import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function cx(...c: Array<string | false | null | undefined>): string {
  return c.filter(Boolean).join(' ');
}

export function Panel(props: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  return (
    <section id={props.id} className={cx('rounded-xl border border-line bg-panel', props.className)}>
      {(props.title || props.actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            {props.title && <h2 className="text-[13px] font-semibold tracking-tight text-fg">{props.title}</h2>}
            {props.subtitle && <p className="text-xs text-muted">{props.subtitle}</p>}
          </div>
          {props.actions && <div className="flex flex-wrap items-center gap-2">{props.actions}</div>}
        </header>
      )}
      <div className={cx('p-4', props.bodyClassName)}>{props.children}</div>
    </section>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; icon?: ReactNode }) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap';
  const sizes = size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-9 px-3.5 text-[13px]';
  const variants: Record<Variant, string> = {
    primary: 'bg-accent text-[#04121c] hover:brightness-110',
    secondary: 'border border-line-strong bg-panel-2 text-fg hover:border-accent/60',
    ghost: 'text-muted hover:bg-panel-2 hover:text-fg',
    danger: 'border border-bad/40 bg-bad/10 text-bad hover:bg-bad/20',
  };
  return (
    <button type="button" className={cx(base, sizes, variants[variant], className)} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export type Tone = 'neutral' | 'ok' | 'warn' | 'bad' | 'accent';

const toneClass: Record<Tone, string> = {
  neutral: 'border-line-strong text-muted',
  ok: 'border-ok/40 text-ok bg-ok/10',
  warn: 'border-warn/40 text-warn bg-warn/10',
  bad: 'border-bad/40 text-bad bg-bad/10',
  accent: 'border-accent/40 text-accent bg-accent/10',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium', toneClass[tone], className)}>
      {children}
    </span>
  );
}

/** Mostrador numérico no estilo de monitor multiparamétrico. */
export function Numeric(props: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  color?: string;
  sub?: ReactNode;
  size?: 'lg' | 'md' | 'sm';
  stale?: boolean;
}) {
  const size = props.size ?? 'md';
  const valueSize = size === 'lg' ? 'text-6xl' : size === 'md' ? 'text-4xl' : 'text-2xl';
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: props.color ?? 'var(--muted)' }}>
          {props.label}
        </span>
        {props.unit && <span className="text-[11px] text-faint">{props.unit}</span>}
      </div>
      <div
        className={cx('num mt-1 font-semibold leading-none', valueSize, props.stale && 'opacity-40')}
        style={{ color: props.color ?? 'var(--text)' }}
      >
        {props.value}
      </div>
      {props.sub && <div className="mt-1.5 text-xs text-muted">{props.sub}</div>}
    </div>
  );
}

export function KeyValue({ rows }: { rows: Array<[ReactNode, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-1.5 text-[13px]">
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 break-words text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Segmented<T extends string | number>(props: {
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={props.ariaLabel} className="inline-flex rounded-lg border border-line-strong bg-panel-2 p-0.5">
      {props.options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === props.value}
          onClick={() => props.onChange(o.value)}
          className={cx(
            'h-7 rounded-md px-2.5 text-xs font-medium transition-colors',
            o.value === props.value ? 'bg-panel text-fg shadow-sm ring-1 ring-line-strong' : 'text-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-faint">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'h-9 w-full rounded-lg border border-line-strong bg-panel-2 px-3 text-[13px] text-fg placeholder:text-faint focus:border-accent focus:outline-none';

export function Callout({ tone = 'neutral', title, children }: { tone?: Tone; title?: ReactNode; children: ReactNode }) {
  const border: Record<Tone, string> = {
    neutral: 'border-line-strong',
    ok: 'border-ok/50',
    warn: 'border-warn/50',
    bad: 'border-bad/50',
    accent: 'border-accent/50',
  };
  return (
    <div className={cx('rounded-lg border-l-2 bg-panel-2 px-3 py-2 text-[13px] text-muted', border[tone])}>
      {title && <div className="mb-0.5 font-medium text-fg">{title}</div>}
      {children}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      {icon && <div className="text-faint">{icon}</div>}
      <div className="text-sm font-medium text-fg">{title}</div>
      {children && <div className="max-w-md text-[13px] text-muted">{children}</div>}
    </div>
  );
}

export function Table(props: { head: ReactNode[]; rows: ReactNode[][]; className?: string; numericFrom?: number }) {
  const nf = props.numericFrom ?? 1;
  return (
    <div className={cx('overflow-x-auto', props.className)}>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-faint">
            {props.head.map((h, i) => (
              <th key={i} className={cx('px-2 py-1.5 font-medium', i >= nf && 'text-right')}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.map((r, i) => (
            <tr key={i} className="border-b border-line/60 last:border-0">
              {r.map((c, j) => (
                <td key={j} className={cx('px-2 py-1.5', j >= nf && 'num text-right')}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
