// Shared UI: the original CafeFlow components + iOS-style controls.
import {createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {AnimatePresence, motion} from 'motion/react';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {AlertTriangle, Check, ChevronRight, ClipboardList, RefreshCw, Search, X} from 'lucide-react';
import {api} from './api';

export const cls = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

// ---------- Data hooks ----------
type Params = Record<string, string | number | undefined>;

export function useData<T>(action: string, params?: Params, enabled = true, refreshMs?: number) {
  return useQuery({queryKey: [action, params], queryFn: () => api<T>(action, undefined, params), enabled, refetchInterval: refreshMs});
}

/** POST an action, then refresh every query and show a toast. */
export function useAction<T = unknown, R = unknown>(action: string, opts: {success?: string; after?: (r: R) => void; params?: Params} = {}) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (body: T) => api<R>(action, body, opts.params),
    onSuccess: r => { void qc.invalidateQueries(); if (opts.success) toast(opts.success); opts.after?.(r); },
    onError: e => toast((e as Error).message, true),
  });
}

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const onChange = () => setMatch(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return match;
}

// ---------- Original CafeFlow components ----------
export function PageTitle({label, title, desc, action}: {label: string; title: ReactNode; desc?: string; action?: ReactNode}) {
  return (
    <div className="page-title">
      <div><span className="eyebrow">{label}</span><h1>{title}</h1>{desc && <p>{desc}</p>}</div>
      {action && <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>{action}</div>}
    </div>
  );
}

export function Panel({title, subtitle, right, children}: {title?: ReactNode; subtitle?: string; right?: ReactNode; children: ReactNode}) {
  return (
    <section className="panel">
      {title && <div className="panel-head"><div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>{right}</div>}
      {children}
    </section>
  );
}

export function Stat({label, value, icon: Icon, hint}: {label: string; value: string; icon: ComponentType<{size?: number}>; hint?: string}) {
  return (
    <div className="stat-card">
      <div className="stat-head"><span>{label}</span><div className="stat-icon"><Icon size={19}/></div></div>
      <div className="stat-value">{value}</div>
      <div className="stat-hint">{hint || 'Dữ liệu hệ thống'}</div>
    </div>
  );
}

type Kind = 'ok' | 'bad' | 'warning' | 'neutral';
export const Status = ({kind = 'neutral', children}: {kind?: Kind; children: ReactNode}) =>
  <span className={`status status-${kind}`}>{children}</span>;

type BtnProps = {variant?: 'primary' | 'outline' | 'ghost' | 'danger'; full?: boolean; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit'; children: ReactNode};
export const Btn = ({variant = 'primary', full, type = 'button', children, ...rest}: BtnProps) =>
  <button type={type} className={cls('btn', `btn-${variant}`, full && 'full-width')} {...rest}>{children}</button>;

export const Loading = () => <div className="empty"><RefreshCw size={24} className="spin"/><p>Đang tải dữ liệu...</p></div>;
export const ErrorNote = ({message}: {message: string}) => <div className="error-note"><AlertTriangle size={18}/>{message}</div>;
export const Empty = ({text = 'Chưa có dữ liệu'}: {text?: string}) => <div className="empty"><ClipboardList size={30}/><p>{text}</p></div>;

/** Shows loading / error, otherwise the children. */
export function Async({q, children}: {q: {isLoading: boolean; error: Error | null}; children: ReactNode}) {
  if (q.isLoading) return <Loading/>;
  if (q.error) return <ErrorNote message={q.error.message}/>;
  return <>{children}</>;
}

// ---------- iOS controls ----------
export const Tile = ({color, children}: {color: string; children: ReactNode}) =>
  <span className="tile" style={{background: color}}>{children}</span>;

/** Inset grouped list section (iOS Settings style). */
export function Group({title, footer, children}: {title?: string; footer?: ReactNode; children: ReactNode}) {
  return (
    <section className="ios-section">
      {title && <div className="ios-section-head"><h4>{title}</h4></div>}
      <div className="list">{children}</div>
      {footer && <div className="ios-section-foot">{footer}</div>}
    </section>
  );
}

type RowProps = {title: ReactNode; sub?: ReactNode; detail?: ReactNode; icon?: ReactNode; right?: ReactNode; danger?: boolean; onClick?: () => void};
export function Row({title, sub, detail, icon, right, danger, onClick}: RowProps) {
  const body = <>
    {icon}
    <div className="row-main"><div className="row-title">{title}</div>{sub && <div className="row-sub">{sub}</div>}</div>
    {detail !== undefined && <div className="row-detail">{detail}</div>}
    {right}
    {onClick && !danger && <ChevronRight size={17} className="chev"/>}
  </>;
  const className = cls('row', !!icon && 'has-tile', danger && 'destructive center');
  return onClick ? <button type="button" className={className} onClick={onClick}>{body}</button> : <div className={className}>{body}</div>;
}

/** Form row: label on the left, input on the right. */
export const Field = ({label, children}: {label: string; children: ReactNode}) =>
  <div className="field-row"><label>{label}</label>{children}</div>;

export function Segmented<T extends string>({value, options, onChange}: {value: T; options: [T, ReactNode][]; onChange: (v: T) => void}) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState({left: 0, width: 0});
  useLayoutEffect(() => {
    const on = ref.current?.querySelector<HTMLElement>('button.on');
    if (on) setThumb({left: on.offsetLeft, width: on.offsetWidth});
  }, [value]);
  return (
    <div className="seg" ref={ref}>
      <span className="thumb" style={{...thumb, opacity: thumb.width ? 1 : 0}}/>
      {options.map(([v, label]) =>
        <button key={v} type="button" className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  );
}

export const Switch = ({on, onChange}: {on: boolean; onChange: (v: boolean) => void}) =>
  <button type="button" role="switch" aria-checked={on} className={cls('switch', on && 'on')} onClick={() => onChange(!on)}/>;

export function SearchBox({value, onChange, placeholder = 'Tìm kiếm'}: {value: string; onChange: (v: string) => void; placeholder?: string}) {
  return (
    <label className="ios-search">
      <Search size={16}/>
      <input value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)}/>
      {value && <button type="button" className="clear" aria-label="Xóa" onClick={() => onChange('')}><X size={11}/></button>}
    </label>
  );
}

/** iOS sheet: slides up on phones, centered card on desktop. */
export function Sheet({open, title, onClose, action, children}: {open: boolean; title: ReactNode; onClose: () => void; action?: ReactNode; children: ReactNode}) {
  const phone = useMedia('(max-width:640px)');
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const hidden = phone ? {y: '100%'} : {opacity: 0, scale: .95};
  const shown = phone ? {y: 0} : {opacity: 1, scale: 1};
  return createPortal(
    <AnimatePresence>
      {open && <>
        <motion.div className="backdrop" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}} onClick={onClose}/>
        <div className="sheet-wrap">
          <motion.div className="sheet" role="dialog" aria-modal="true" initial={hidden} animate={shown} exit={hidden}
            transition={{type: 'spring', damping: 32, stiffness: 380}}>
            <div className="sheet-bar">
              <span className="grabber"/>
              <button type="button" className="sheet-close" aria-label="Đóng" onClick={onClose}><X size={17}/></button>
              <h2>{title}</h2>
              <div>{action}</div>
            </div>
            <div className="sheet-body">{children}</div>
          </motion.div>
        </div>
      </>}
    </AnimatePresence>,
    document.body,
  );
}

export const SheetAction = ({onClick, disabled, children}: {onClick: () => void; disabled?: boolean; children: ReactNode}) =>
  <button type="button" className="sheet-action" onClick={onClick} disabled={disabled}>{children}</button>;

// ---------- iOS alert + toast ----------
type AskOptions = {title: string; message?: string; ok: string; danger?: boolean; input?: string};
type Pending = AskOptions & {resolve: (v: string | null) => void};
type Toast = {id: number; text: string; error: boolean};
const Ctx = createContext({ask: async (_: AskOptions): Promise<string | null> => null, toast: (_: string, __?: boolean) => {}});

/** ask() returns null when cancelled, otherwise 'ok' or the typed text. */
export const useAsk = () => useContext(Ctx).ask;
export const useToast = () => useContext(Ctx).toast;

export function Overlays({children}: {children: ReactNode}) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [text, setText] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);

  const ask = (o: AskOptions) => new Promise<string | null>(resolve => { setText(''); setPending({...o, resolve}); });
  const toast = (t: string, error = false) => {
    const id = Date.now();
    setToasts(list => [...list, {id, text: t, error}]);
    setTimeout(() => setToasts(list => list.filter(x => x.id !== id)), error ? 4000 : 2400);
  };
  const close = (v: string | null) => { pending?.resolve(v); setPending(null); };

  return (
    <Ctx.Provider value={{ask, toast}}>
      {children}
      {createPortal(<>
        {pending && <>
          <div className="backdrop" style={{zIndex: 250}}/>
          <div className="sheet-wrap" style={{zIndex: 251, alignItems: 'center'}}>
            <motion.form className="alert glass" initial={{opacity: 0, scale: 1.1}} animate={{opacity: 1, scale: 1}}
              onSubmit={e => { e.preventDefault(); if (!pending.input || text.trim()) close(pending.input ? text.trim() : 'ok'); }}>
              <div className="alert-body">
                <h3>{pending.title}</h3>
                {pending.message && <p>{pending.message}</p>}
                {pending.input && <input autoFocus placeholder={pending.input} value={text} onChange={e => setText(e.target.value)}/>}
              </div>
              <div className="alert-actions">
                <button type="button" onClick={() => close(null)}>Hủy</button>
                <button type="submit" className={cls('bold', pending.danger && 'red')}>{pending.ok}</button>
              </div>
            </motion.form>
          </div>
        </>}
        <div className="toast-host">
          <AnimatePresence>
            {toasts.map(t =>
              <motion.div key={t.id} className="toast glass" initial={{opacity: 0, y: -20}} animate={{opacity: 1, y: 0}} exit={{opacity: 0, y: -20}}>
                <Tile color={t.error ? '#FF3B30' : '#34C759'}>{t.error ? <AlertTriangle size={14}/> : <Check size={15}/>}</Tile>
                {t.text}
              </motion.div>)}
          </AnimatePresence>
        </div>
      </>, document.body)}
    </Ctx.Provider>
  );
}
