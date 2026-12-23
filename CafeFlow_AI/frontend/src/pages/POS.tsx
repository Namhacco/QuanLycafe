import {useEffect, useMemo, useState} from 'react';
import {ArrowLeft, CheckCircle2, ChevronRight, Coffee, Minus, PauseCircle, Plus, Printer, ShoppingBag, Utensils} from 'lucide-react';
import '../../../assets/stock.js';
import {DISCOUNT_REASONS, isLead, money, vietQr, type CafeTable, type Category, type MenuItem, type Order} from '../api';
import {useApp} from '../App';
import {Async, Btn, Empty, ErrorNote, Field, Group, PageTitle, SearchBox, Segmented, Sheet, cls, useAction, useData} from '../ui';
import {Receipt} from './Orders';

// stock.js is shared with the PHP POS: it checks the cart against current stock.
type Limits = Record<number, [number, number][]>;
declare global { var cartStock: (limits: Limits, cart: Cart) => {invalid: boolean; reason: (id: number) => string}; }
type Cart = Record<number, number>;
type Line = {item: MenuItem; qty: number};
/** null = still choosing, '' = take away, otherwise the table name. */
type Seat = string | null;

/** Held orders: each table keeps its cart on this device until it is paid, so switching tables loses nothing. */
const HELD_KEY = 'cafeflow.pos.held';
type Held = Record<string, Cart>;
const readHeld = (): Held => { try { return JSON.parse(localStorage.getItem(HELD_KEY) || '{}') || {}; } catch { return {}; } };
const writeHeld = (seat: string, cart: Cart) => {
  const held = readHeld();
  const kept = Object.fromEntries(Object.entries(cart).filter(([, q]) => q > 0));
  if (Object.keys(kept).length) held[seat] = kept; else delete held[seat];
  try { localStorage.setItem(HELD_KEY, JSON.stringify(held)); } catch { /* private mode: holding is best effort */ }
};
const heldCount = (cart?: Cart) => Object.values(cart || {}).reduce((s, q) => s + q, 0);

/** Idempotency key for one checkout attempt (the server accepts 16–64 of A-Z a-z 0-9 _ -). */
export function newRequestId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // crypto.randomUUID needs HTTPS or localhost; tablets on the shop LAN use plain http://192.168…
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}

export default function POS() {
  const [seat, setSeat] = useState<Seat>(null);
  const [done, setDone] = useState<Order | null>(null);
  return <>
    {seat === null
      ? <SeatPicker onPick={setSeat}/>
      : <Menu seat={seat} onChangeSeat={() => setSeat(null)} onDone={order => { setSeat(null); setDone(order); }}/>}
    <Success order={done} onClose={() => setDone(null)}/>
  </>;
}

/** Step 1: choose a table (or take away) before choosing drinks. */
function SeatPicker({onPick}: {onPick: (s: string) => void}) {
  const q = useData<{items: CafeTable[]}>('tables');
  const tables = (q.data?.items || []).filter(t => Number(t.is_active));
  const busy = (t: CafeTable) => !!t.last_order_at && Date.now() - new Date(t.last_order_at.replace(' ', 'T')).getTime() < 3600_000;
  const areas = [...new Set(tables.map(t => t.area))];
  const held = readHeld();
  const pin = (seat: string) => heldCount(held[seat]) > 0 && <span className="held-pin" title="Đơn đang giữ"><PauseCircle size={12}/> {heldCount(held[seat])}</span>;
  return <>
    <PageTitle label="POINT OF SALE · BƯỚC 1" title={<>Khách ngồi <em>bàn nào?</em></>} desc="Chọn bàn trước, sau đó mới chọn món. Chấm cam: bàn vừa có đơn trong 1 giờ. Số trên bàn: món đang giữ chưa thanh toán."/>
    <button className="takeaway-card" onClick={() => onPick('')}><ShoppingBag size={22}/><strong>Mang đi</strong><span>Khách không ngồi tại quán</span>{pin('')}<ChevronRight size={18}/></button>
    <Async q={q}>
      {areas.map(area => <section key={area} className="seat-area">
        <h3>{area}</h3>
        <div className="table-picker big">
          {tables.filter(t => t.area === area).map(t =>
            <button key={t.id} className={cls('table-chip', busy(t) && 'busy', heldCount(held[t.name]) > 0 && 'held')} onClick={() => onPick(t.name)}>
              {pin(t.name)}<strong>{t.name}</strong><small>{t.seats} ghế</small>
            </button>)}
        </div>
      </section>)}
      {!tables.length && <Empty text="Chưa có bàn. Leader hoặc chủ quán thêm bàn ở Cài đặt."/>}
    </Async>
  </>;
}

/** Step 2: drinks for the chosen seat, then payment. */
function Menu({seat, onChangeSeat, onDone}: {seat: string; onChangeSeat: () => void; onDone: (o: Order) => void}) {
  const q = useData<{limits: Limits; items: MenuItem[]; categories: Category[]}>('menu');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(0);
  const [cart, setCart] = useState<Cart>(() => readHeld()[seat] || {});
  useEffect(() => writeHeld(seat, cart), [seat, cart]);
  const [step, setStep] = useState<'' | 'cart' | 'pay'>('');

  const menu = (q.data?.items || []).filter(x => Number(x.is_active));
  const stock = cartStock(q.data?.limits || {}, cart);
  const visible = menu.filter(x => (!category || Number(x.category_id) === category) && x.name.toLowerCase().includes(search.toLowerCase()));
  const lines: Line[] = menu.filter(x => cart[x.id]).map(item => ({item, qty: cart[item.id]}));
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const subtotal = lines.reduce((s, l) => s + Number(l.item.price) * l.qty, 0);
  const add = (id: number, delta: number) => setCart(c => ({...c, [id]: Math.max(0, (c[id] || 0) + delta)}));
  const seatLabel = seat ? `Bàn ${seat}` : 'Mang đi';

  const cartBody = <>
    <CartLines lines={lines} add={add} canAdd={id => !stock.reason(id)}/>
    <div className="cart-checkout">
      <div className="cart-total"><span>Tạm tính</span><strong>{money(subtotal)}</strong></div>
      {stock.invalid && <ErrorNote message="Kho vừa thay đổi. Giảm số lượng hoặc xóa món rồi thử lại."/>}
      <Btn full disabled={!count || stock.invalid} onClick={() => setStep('pay')}>Thanh toán <ChevronRight size={17}/></Btn>
    </div>
  </>;

  return <>
    <PageTitle label="POINT OF SALE · BƯỚC 2" title={<>{seatLabel}, <em>chọn món.</em></>} desc="Chạm món để thêm vào đơn. Kho được kiểm tra ngay khi chọn."/>
    <div className="pos-info-strip">
      <span>{seat ? <Utensils size={17}/> : <ShoppingBag size={17}/>} {seatLabel.toUpperCase()}</span>
      <strong>Chọn bàn → Chọn món → Thanh toán</strong>
      <button className="pos-info-end link-btn" onClick={onChangeSeat}><ArrowLeft size={16}/> {count ? 'Giữ đơn, đổi bàn' : 'Đổi bàn'}</button>
    </div>

    <div className="pos-grid">
      <div className="pos-products">
        <div className="pos-toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Tìm món..."/></div>
        <div className="category-tabs">
          <button className={!category ? 'selected' : ''} onClick={() => setCategory(0)}>Tất cả</button>
          {q.data?.categories.map(c => <button key={c.id} className={category === c.id ? 'selected' : ''} onClick={() => setCategory(c.id)}>{c.name}</button>)}
        </div>
        <Async q={q}>
          <div className="product-grid">
            {visible.map((p, i) => {
              const reason = stock.reason(p.id);
              return (
                <button key={p.id} className="product-card" disabled={!!reason} onClick={() => add(p.id, 1)}>
                  {cart[p.id] > 0 && <span className="qty-pin">{cart[p.id]}</span>}
                  <div className={`product-visual visual-${i % 5}`}><span className="product-emoji">{p.icon || '☕'}</span></div>
                  <div className="product-details">
                    <span>{reason || p.category_name || 'Đồ uống'}</span>
                    <h4>{p.name}</h4>
                    <div className="product-price">{money(p.price)} {!reason && <span className="add-circle"><Plus size={17}/></span>}</div>
                  </div>
                </button>
              );
            })}
            {!visible.length && <Empty text="Không tìm thấy món phù hợp"/>}
          </div>
        </Async>
      </div>

      <section className="cart-panel desktop-only">
        <div className="cart-heading">
          <div><span className="eyebrow">{seatLabel.toUpperCase()}</span><h3>Đơn hàng hiện tại</h3></div>
          <div className="cart-counter">{count}</div>
        </div>
        {cartBody}
      </section>
    </div>

    {/* Phones: floating cart bar → cart sheet */}
    {count > 0 && <button className="cart-fab" onClick={() => setStep('cart')}>
      <ShoppingBag size={20}/><span className="count">{count}</span><strong>{money(subtotal)}</strong><span className="go">Xem đơn <ChevronRight size={16}/></span>
    </button>}
    <Sheet open={step === 'cart'} title={`Đơn hàng · ${seatLabel}`} onClose={() => setStep('')}>{cartBody}</Sheet>
    <Checkout open={step === 'pay'} seat={seat} lines={lines} subtotal={subtotal} onClose={() => setStep('')} onDone={o => { writeHeld(seat, {}); setCart({}); onDone(o); }}/>
  </>;
}

function CartLines({lines, add, canAdd}: {lines: Line[]; add: (id: number, d: number) => void; canAdd: (id: number) => boolean}) {
  if (!lines.length) return <Empty text="Chọn một món để bắt đầu"/>;
  return (
    <div className="cart-lines">
      {lines.map(({item, qty}) =>
        <div className="cart-line" key={item.id}>
          <div className="cart-item-icon">{item.icon || '☕'}</div>
          <div className="cart-info">
            <strong>{item.name}</strong><small>{money(item.price)}</small>
            <div className="qty-controls">
              <button aria-label="Giảm" onClick={() => add(item.id, -1)}><Minus size={13}/></button>
              <span>{qty}</span>
              <button aria-label="Tăng" disabled={!canAdd(item.id)} onClick={() => add(item.id, 1)}><Plus size={13}/></button>
            </div>
          </div>
          <strong>{money(Number(item.price) * qty)}</strong>
        </div>)}
    </div>
  );
}

type Method = 'cash' | 'transfer' | 'sandbox';
const PERCENTS = [0, 10, 20, 30, 50, 100];

function Checkout({open, seat, lines, subtotal, onClose, onDone}: {open: boolean; seat: string; lines: Line[]; subtotal: number; onClose: () => void; onDone: (o: Order) => void}) {
  const {settings, user} = useApp();
  const lead = isLead(user.role);
  const [method, setMethod] = useState<Method>('cash');
  const [reference, setReference] = useState('');
  const [received, setReceived] = useState('');
  const [bank, setBank] = useState<'1' | '2'>('1');
  const [percent, setPercent] = useState(0);
  const [reason, setReason] = useState('');
  const [cash, setCash] = useState(0);
  const [note, setNote] = useState('');

  const discount = Math.round(subtotal * percent / 100);
  const total = subtotal - discount;
  const cashOptions = [total, 50000, 100000, 200000, 500000].filter((v, i, a) => v >= total && a.indexOf(v) === i);
  const hasBank2 = !!(settings.bank2_bin && settings.bank2_account);
  const qr = vietQr(settings, total, `${settings.store_name} ${seat ? 'ban ' + seat : 'mang di'}`, bank === '2' ? 2 : 1);

  const pay = useAction<object, {order: Order}>('checkout', {
    success: 'Thanh toán thành công',
    after: r => { onDone(r.order); setPercent(0); setReason(''); setCash(0); setNote(''); setReference(''); setReceived(''); },
  });
  const transfer = method === 'transfer';
  const amount = received.trim() || String(total);
  const order = {
    cart: lines.map(l => ({id: l.item.id, qty: l.qty})),
    payment_method: method, bank: Number(bank), note, discount_percent: percent, discount_reason: percent ? reason : '',
    order_type: seat ? 'dine_in' : 'take_away', table_label: seat,
    cash_received: method === 'cash' && cash ? cash : null,
    ...(transfer ? {transfer_reference: reference, transfer_amount: amount} : {}),
  };
  // Same order → same key: a double tap or a retry after a dropped connection returns the first invoice.
  // Any change to the order (items, payment, discount…) makes a new key.
  const fingerprint = JSON.stringify(order);
  const requestId = useMemo(newRequestId, [fingerprint]);
  const submit = () => pay.mutate({...order, request_id: requestId});
  const amountOk = /^\d{1,12}(\.\d{1,2})?$/.test(amount) && Math.round(Number(amount) * 100) === Math.round(total * 100);
  const blocked = percent > 0 && !reason ? 'Chọn lý do giảm giá'
    : transfer && reference.trim().length < 4 ? 'Nhập mã giao dịch'
    : transfer && !amountOk ? 'Số tiền nhận chưa khớp' : '';

  return (
    <Sheet open={open} title={`Thanh toán · ${seat ? 'Bàn ' + seat : 'Mang đi'}`} onClose={onClose}>
      <Group title="Giảm giá" footer={percent ? `Giảm ${money(discount)}. Bill giảm giá được liệt kê trong báo cáo ca.` : 'Chọn % nếu là bill giảm giá (Bảo vệ, DJ, Cổ đông, order lỗi…).'}>
        <div className="pill-row">{PERCENTS.map(p => <button key={p} className={cls('pill', percent === p && 'on')} onClick={() => setPercent(p)}>{p ? `${p}%` : 'Không'}</button>)}</div>
        {percent > 0 && <div className="pill-row">{DISCOUNT_REASONS.map(r => <button key={r} className={cls('pill', reason === r && 'on')} onClick={() => setReason(r)}>{r}</button>)}</div>}
        <Field label="Ghi chú"><input value={note} onChange={e => setNote(e.target.value)} placeholder="Ít đá, không đường…"/></Field>
      </Group>

      <Group title="Phương thức thanh toán">
        <div style={{padding: 10}}><Segmented value={method} onChange={setMethod}
          options={lead ? [['cash', 'Tiền mặt'], ['transfer', 'Chuyển khoản'], ['sandbox', 'Demo']] : [['cash', 'Tiền mặt'], ['sandbox', 'Demo']]}/></div>
        {!lead && <p className="muted pos-hint">Khách chuyển khoản: gọi Leader xác nhận theo sao kê ngân hàng.</p>}
        {method === 'sandbox' && <p className="muted pos-hint">Đơn Demo để tập luyện: có hóa đơn nhưng không trừ kho, không tính doanh thu và báo cáo.</p>}
      </Group>

      {method === 'cash' && total > 0 && <Group title="Khách đưa" footer={cash ? <>Tiền thối: <b>{money(cash - total)}</b></> : 'Không bắt buộc.'}>
        <div className="cash-grid" style={{padding: 10}}>
          {cashOptions.map(v => <button key={v} className={cash === v ? 'on' : ''} onClick={() => setCash(cash === v ? 0 : v)}>{v === total ? 'Đủ tiền' : money(v)}</button>)}
        </div>
      </Group>}

      {method === 'transfer' && <Group title="Mã VietQR" footer="Xác nhận khi khách đã chuyển khoản.">
        {hasBank2 && <div style={{padding: 10}}><Segmented value={bank} onChange={setBank} options={[['1', settings.bank_name || 'Ngân hàng 1'], ['2', settings.bank2_name || 'Ngân hàng 2']]}/></div>}
        {qr ? <div className="qr"><img src={qr} alt="Mã VietQR"/></div> : <p className="muted" style={{padding: 14}}>Chưa cấu hình tài khoản ngân hàng (Cài đặt → Ngân hàng).</p>}
      </Group>}
      {transfer && <Group title="Đối soát chuyển khoản" footer="Mỗi mã giao dịch chỉ dùng cho một hóa đơn. Số tiền phải khớp tổng cộng.">
        <Field label="Mã giao dịch ngân hàng"><input value={reference} onChange={e => setReference(e.target.value)} placeholder="VD: FT24357ABC12" autoComplete="off"/></Field>
        <Field label="Số tiền đã nhận"><input value={received} onChange={e => setReceived(e.target.value.replace(/[^\d.]/g, ''))} placeholder={String(total)} inputMode="decimal"/></Field>
      </Group>}

      <div className="cart-total"><span>Tổng cộng</span><strong>{money(total)}</strong></div>
      <Btn full disabled={pay.isPending || !lines.length || !!blocked} onClick={submit}>
        <CheckCircle2 size={17}/> {pay.isPending ? 'Đang tạo hóa đơn...' : blocked || `Xác nhận ${money(total)}`}
      </Btn>
    </Sheet>
  );
}

function Success({order, onClose}: {order: Order | null; onClose: () => void}) {
  const {settings} = useApp();
  return (
    <Sheet open={!!order} title="Thanh toán thành công" onClose={onClose}>
      {order && <>
        <div className="success-screen"><CheckCircle2 size={40}/><h2>{money(order.total)}</h2><p>Hóa đơn {order.order_code} đã được lưu. Kho đã được trừ.</p></div>
        <Receipt order={order} settings={settings}/>
        <div className={cls('grid-2')} style={{marginTop: 16}}>
          <Btn variant="outline" onClick={() => window.print()}><Printer size={16}/> In hóa đơn</Btn>
          <Btn onClick={onClose}><Coffee size={16}/> Đơn mới</Btn>
        </div>
      </>}
    </Sheet>
  );
}
