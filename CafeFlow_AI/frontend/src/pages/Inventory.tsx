import {useState} from 'react';
import {AlertTriangle, Boxes, PackageX, Plus, Wallet} from 'lucide-react';
import {isLead, isOwner, money, number, type Forecast, type Ingredient} from '../api';
import {useApp} from '../App';
import {Async, Btn, Empty, Field, Group, PageTitle, Panel, Row, SearchBox, Segmented, Sheet, SheetAction, Stat, Status, useAction, useAsk, useData, useToast} from '../ui';

// Forecast status from the last 14 days of sales: out / low (≤ 3 days or under threshold) / soon (≤ 7 days) / ok.
const STATUS: Record<Forecast['status'], [kind: 'bad' | 'warning' | 'neutral' | 'ok', label: string]> = {out: ['bad', 'Hết hàng'], low: ['warning', 'Cần nhập ngay'], soon: ['neutral', 'Sắp hết'], ok: ['ok', 'Đủ hàng']};
const GROUPS = ['Cà phê & Trà', 'Sữa & Kem', 'Syrup & Sốt', 'Mứt & Trái cây ngâm', 'Trái cây & Rau', 'Bột', 'Topping & Bánh', 'Base pha sẵn', 'Gia vị', 'Khác'];
type Mode = 'restock' | 'adjust' | 'waste';
const MODE: Record<Mode, [title: string, label: string, footer: string]> = {
  restock: ['Nhập kho', 'Số lượng nhập', 'Cộng vào tồn kho. Ghi số phiếu / nhà cung cấp vào ghi chú.'],
  adjust: ['Kiểm kê', 'Số đếm thực tế', 'Tồn kho được đặt bằng số đếm; chênh lệch ghi vào thẻ kho.'],
  waste: ['Xuất hủy', 'Số lượng hủy', 'Trừ khỏi tồn kho. Bắt buộc ghi lý do: hư, đổ, hết hạn…'],
};
const EMPTY = {id: 0, name: '', unit: 'g', stock_qty: 0, min_qty: 0, unit_cost: 0, category: 'Khác'};
const today = () => new Date().toISOString().slice(0, 10);

type StockRow = {id: number; name: string; unit: string; category: string; opening: number; received: number; used: number; wasted: number; variance: number; closing: number;
  daily_use: number; value?: number; used_value?: number; wasted_value?: number};

/** Nhập – Xuất – Tồn: opening + received − used − wasted ± count variance = closing. */
function StockReport({owner}: {owner: boolean}) {
  const [from, setFrom] = useState(today().slice(0, 8) + '01');
  const [to, setTo] = useState(today());
  const q = useData<{items: StockRow[]}>('stock_report', {from, to});
  const items = q.data?.items || [];
  const sum = (k: 'value' | 'used_value' | 'wasted_value') => items.reduce((s, r) => s + Number(r[k] || 0), 0);
  return <Panel title="Báo cáo Nhập – Xuất – Tồn" subtitle="Tồn đầu + Nhập − Xuất bán − Hủy ± Chênh lệch kiểm kê = Tồn cuối."
    right={<div className="table-actions"><input type="date" value={from} onChange={e => e.target.value && setFrom(e.target.value)}/><input type="date" value={to} onChange={e => e.target.value && setTo(e.target.value)}/></div>}>
    {owner && <div className="stats-grid stats-three">
      <Stat label="Giá trị tồn cuối kỳ" value={money(sum('value'))} icon={Wallet}/>
      <Stat label="Giá vốn đã dùng (bán)" value={money(sum('used_value'))} icon={Boxes}/>
      <Stat label="Giá trị hủy" value={money(sum('wasted_value'))} icon={PackageX}/>
    </div>}
    <Async q={q}>{items.length ? <div className="table-scroll"><table>
      <thead><tr><th>Nhóm</th><th>Nguyên liệu</th><th>ĐVT</th><th>Tồn đầu</th><th>Nhập</th><th>Xuất bán</th><th>Hủy</th><th>Chênh lệch KK</th><th>Tồn cuối</th><th>Dùng/ngày</th>{owner && <th>Giá trị tồn</th>}</tr></thead>
      <tbody>{items.map(r => <tr key={r.id}>
        <td className="row-sub">{r.category}</td><td className="cell-strong">{r.name}</td><td>{r.unit}</td><td>{number(r.opening)}</td>
        <td>{Number(r.received) ? `+${number(r.received)}` : '—'}</td><td>{Number(r.used) ? `−${number(r.used)}` : '—'}</td>
        <td className={Number(r.wasted) ? 'text-bad' : ''}>{Number(r.wasted) ? `−${number(r.wasted)}` : '—'}</td>
        <td className={Number(r.variance) < 0 ? 'text-bad' : ''}>{Number(r.variance) ? `${Number(r.variance) > 0 ? '+' : ''}${number(r.variance)}` : '—'}</td>
        <td className="cell-strong">{number(r.closing)}</td><td>{number(r.daily_use)}</td>{owner && <td>{money(r.value || 0)}</td>}
      </tr>)}</tbody>
    </table></div> : <Empty text="Chưa có dữ liệu kho"/>}</Async>
  </Panel>;
}

export default function Inventory() {
  const {user} = useApp();
  const lead = isLead(user.role); // receive, count, write off
  const owner = isOwner(user.role); // add/edit items, see cost and value
  const ask = useAsk();
  const q = useData<{items: Ingredient[]}>('ingredients');
  const fc = useData<{items: Forecast[]}>('forecast');
  const forecast = (id: number) => fc.data?.items.find(f => f.id === id);
  const status = (x: Ingredient) => forecast(x.id)?.status || 'ok';
  const [tab, setTab] = useState<'stock' | 'report' | 'order'>('stock');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low'>('all');
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  const [stockOf, setStockOf] = useState<{item: Ingredient; mode: Mode} | null>(null);
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');

  const closeStock = () => { setStockOf(null); setQty(''); setNote(''); };
  const save = useAction('ingredient_save', {success: 'Đã lưu nguyên liệu', after: () => setEdit(null)});
  const remove = useAction<{id: number}>('ingredient_delete', {success: 'Đã xóa nguyên liệu', after: () => setEdit(null)});
  const restock = useAction('restock', {success: 'Đã nhập kho', after: closeStock});
  const adjust = useAction('stock_adjust', {success: 'Đã cập nhật kiểm kê', after: closeStock});
  const waste = useAction('stock_waste', {success: 'Đã ghi xuất hủy', after: closeStock});

  const all = q.data?.items || [];
  const items = all.filter(x => (filter === 'all' || status(x) !== 'ok') && x.name.toLowerCase().includes(search.toLowerCase()));
  const groups = [...GROUPS, ...new Set(all.map(x => x.category).filter(c => !GROUPS.includes(c)))].map(g => [g, items.filter(x => (x.category || 'Khác') === g)] as const).filter(([, l]) => l.length);
  const stockValue = all.reduce((s, x) => s + Math.max(0, Number(x.stock_qty)) * Number(x.unit_cost || 0), 0);
  const submitStock = () => {
    if (!stockOf) return;
    const id = stockOf.item.id;
    if (stockOf.mode === 'restock') restock.mutate({ingredient_id: id, qty: Number(qty), note});
    else if (stockOf.mode === 'waste') waste.mutate({ingredient_id: id, qty: Number(qty), note});
    else adjust.mutate({ingredient_id: id, counted_qty: Number(qty), note});
  };
  const busy = restock.isPending || adjust.isPending || waste.isPending;

  return <>
    <PageTitle label="INVENTORY CONTROL" title={<>Kho nguyên liệu, <em>rõ từng gram.</em></>}
      desc="Tồn kho tự trừ theo công thức mỗi khi bán. Nhập kho khi nhận hàng, kiểm kê cuối ca, xuất hủy khi hư hỏng. Dự báo theo mức dùng 14 ngày gần nhất."
      action={lead && <Btn onClick={() => setEdit(EMPTY)}><Plus size={17}/> Thêm nguyên liệu</Btn>}/>
    <div className="stats-grid">
      <Stat label="Mã nguyên liệu" value={number(all.length)} icon={Boxes} hint={`${groups.length || GROUPS.length} nhóm`}/>
      <Stat label="Cần nhập ngay" value={number(all.filter(x => ['out', 'low'].includes(status(x))).length)} icon={AlertTriangle} hint="Hết hoặc đủ dùng ≤ 3 ngày"/>
      <Stat label="Sắp hết" value={number(all.filter(x => status(x) === 'soon').length)} icon={PackageX} hint="Đủ dùng ≤ 7 ngày"/>
      {owner && <Stat label="Giá trị tồn kho" value={money(stockValue)} icon={Wallet} hint="Theo giá vốn hiện tại"/>}
    </div>
    <div className="toolbar"><Segmented value={tab} onChange={setTab} options={[['stock', 'Tồn kho'], ['report', 'Nhập – Xuất – Tồn'], ...(lead ? [['order', 'Đặt hàng NCC'] as ['order', string]] : [])]}/></div>

    {tab === 'stock' && <Panel title="Tồn kho hiện tại" right={<SearchBox value={search} onChange={setSearch} placeholder="Tìm nguyên liệu..."/>}>
      <div className="toolbar"><Segmented value={filter} onChange={setFilter} options={[['all', 'Tất cả'], ['low', 'Cần nhập']]}/></div>
      <Async q={q}>
        {groups.length ? <div className="table-scroll"><table>
          <thead><tr><th>Nguyên liệu</th><th>Tồn hiện tại</th><th>Tồn tối thiểu</th><th>Dùng/ngày</th><th>Đủ dùng</th><th>Nên nhập</th>{owner && <th>Giá vốn/ĐVT</th>}{owner && <th>Giá trị tồn</th>}<th>Trạng thái</th><th></th></tr></thead>
          <tbody>{groups.map(([g, list]) => [
            <tr key={g} className="group-row"><td colSpan={owner ? 10 : 8}>{g} · {list.length} mã</td></tr>,
            ...list.map(x => { const f = forecast(x.id); const st = STATUS[status(x)]; return (
              <tr key={x.id}>
                <td className="cell-strong">{x.name}</td>
                <td>{number(x.stock_qty)} {x.unit}</td>
                <td>{number(x.min_qty)} {x.unit}</td>
                <td>{f ? `${number(f.daily_use)} ${x.unit}` : '—'}</td>
                <td>{f?.days_left == null ? '—' : `${number(f.days_left)} ngày`}</td>
                <td className="cell-strong">{f?.order_qty ? `${number(f.order_qty)} ${x.unit}` : '—'}</td>
                {owner && <td>{money(x.unit_cost)}</td>}
                {owner && <td>{money(Math.max(0, Number(x.stock_qty)) * Number(x.unit_cost))}</td>}
                <td><Status kind={st[0]}>{st[1]}</Status></td>
                <td>{lead && <div className="table-actions">
                  <Btn variant="outline" onClick={() => setStockOf({item: x, mode: 'restock'})}>Nhập</Btn>
                  <Btn variant="outline" onClick={() => { setQty(String(Number(x.stock_qty))); setStockOf({item: x, mode: 'adjust'}); }}>Kiểm kê</Btn>
                  <Btn variant="ghost" onClick={() => setStockOf({item: x, mode: 'waste'})}>Hủy</Btn>
                  {lead && <Btn variant="ghost" onClick={() => setEdit({...x, stock_qty: Number(x.stock_qty), min_qty: Number(x.min_qty), unit_cost: Number(x.unit_cost), category: x.category || 'Khác'})}>Sửa</Btn>}
                </div>}</td>
              </tr>); })])}
          </tbody>
        </table></div> : <Empty text={filter === 'low' ? 'Không có nguyên liệu nào sắp hết' : 'Chưa có nguyên liệu'}/>}
      </Async>
    </Panel>}
    {tab === 'report' && <StockReport owner={owner}/>}
    {tab === 'order' && lead && <Supplies/>}

    <Sheet open={!!stockOf} title={stockOf ? `${MODE[stockOf.mode][0]}: ${stockOf.item.name}` : ''} onClose={closeStock}
      action={<SheetAction disabled={qty === '' || busy || (stockOf?.mode === 'waste' && !note.trim())} onClick={submitStock}>Xong</SheetAction>}>
      {stockOf && <Group footer={`Tồn hiện tại: ${number(stockOf.item.stock_qty)} ${stockOf.item.unit}. ${MODE[stockOf.mode][2]}`}>
        <Field label={`${MODE[stockOf.mode][1]} (${stockOf.item.unit})`}>
          <input autoFocus type="number" min={0} step="any" value={qty} onChange={e => setQty(e.target.value)} placeholder="0"/>
        </Field>
        <Field label={stockOf.mode === 'waste' ? 'Lý do hủy' : 'Ghi chú'}><input value={note} maxLength={300} onChange={e => setNote(e.target.value)}
          placeholder={stockOf.mode === 'restock' ? 'VD: PN-0123 · Cường Quật' : stockOf.mode === 'waste' ? 'VD: sữa hết hạn, đổ vỡ' : 'VD: kiểm kê cuối ca'}/></Field>
      </Group>}
    </Sheet>

    <Sheet open={!!edit} title={edit?.id ? 'Sửa nguyên liệu' : 'Thêm nguyên liệu'} onClose={() => setEdit(null)}
      action={<SheetAction disabled={!edit?.name.trim() || save.isPending} onClick={() => save.mutate(edit)}>Lưu</SheetAction>}>
      {edit && <>
        <Group>
          <Field label="Tên nguyên liệu"><input value={edit.name} onChange={e => setEdit({...edit, name: e.target.value})}/></Field>
          <Field label="Nhóm"><select value={edit.category} onChange={e => setEdit({...edit, category: e.target.value})}>{GROUPS.map(g => <option key={g}>{g}</option>)}</select></Field>
          <Field label="Đơn vị tính">
            <select value={edit.unit} onChange={e => setEdit({...edit, unit: e.target.value})}>{['g', 'kg', 'ml', 'l', 'cái', 'viên', 'lá', 'lát', 'cục', 'gói', 'hộp'].map(u => <option key={u}>{u}</option>)}</select>
          </Field>
          {!edit.id && <Field label="Tồn kho ban đầu"><input type="number" min={0} step="any" value={edit.stock_qty} onChange={e => setEdit({...edit, stock_qty: Number(e.target.value)})}/></Field>}
          <Field label="Tồn tối thiểu (cảnh báo)"><input type="number" min={0} step="any" value={edit.min_qty} onChange={e => setEdit({...edit, min_qty: Number(e.target.value)})}/></Field>
          {owner && <Field label="Giá vốn / đơn vị (₫)"><input type="number" min={0} step="any" value={edit.unit_cost} onChange={e => setEdit({...edit, unit_cost: Number(e.target.value)})}/></Field>}
        </Group>
        {edit.id > 0 && <Group footer="Chỉ xóa được nguyên liệu chưa dùng trong công thức và chưa có lịch sử kho.">
          <Row danger title="Xóa nguyên liệu" onClick={async () => { if (await ask({title: `Xóa “${edit.name}”?`, ok: 'Xóa', danger: true})) remove.mutate({id: edit.id}); }}/>
        </Group>}
      </>}
    </Sheet>
  </>;
}

type Supply = {id: number; name: string; min_qty: number; max_qty: number; stock_qty: number; order_qty: number; note: string | null; supplier: string | null};

/** Purchase list (the store's "Order NVL" sheet): count the packs left, the app says how many to order (max − stock). */
function Supplies() {
  const q = useData<{items: Supply[]}>('supplies');
  const save = useAction<Supply>('supply_save', {success: 'Đã cập nhật tồn'});
  const toast = useToast();
  const items = q.data?.items || [];
  const need = items.filter(s => s.order_qty > 0 && s.stock_qty <= s.min_qty);
  const text = () => Object.entries(need.reduce<Record<string, Supply[]>>((g, s) => ({...g, [s.supplier || 'Khác']: [...(g[s.supplier || 'Khác'] || []), s]}), {}))
    .map(([who, list]) => `${who}:\n${list.map(s => `- ${s.name}: ${s.order_qty}`).join('\n')}`).join('\n\n');
  return <Panel title={`Đặt nguyên vật liệu · ${need.length} món cần đặt`} subtitle="Cần đặt = MAX − tồn, khi tồn ≤ MIN. Nhập số tồn sau khi kiểm kho."
    right={need.length > 0 && <Btn variant="outline" onClick={() => { void navigator.clipboard.writeText(`ĐƠN ĐẶT NVL ${new Date().toLocaleDateString('vi-VN')}\n\n${text()}`); toast('Đã sao chép đơn đặt hàng'); }}>Sao chép đơn đặt</Btn>}>
    <Async q={q}>{items.length ? <div className="table-scroll"><table>
      <thead><tr><th>Nguyên vật liệu</th><th>Nhà cung cấp</th><th>Min</th><th>Max</th><th>Tồn</th><th>Cần đặt</th><th>Ghi chú</th></tr></thead>
      <tbody>{items.map(s => <tr key={s.id}>
        <td className="cell-strong">{s.name}</td><td>{s.supplier || '—'}</td><td>{s.min_qty}</td><td>{s.max_qty}</td>
        <td><input type="number" min={0} defaultValue={s.stock_qty} style={{width: 70}} onBlur={e => Number(e.target.value) !== s.stock_qty && save.mutate({...s, stock_qty: Number(e.target.value)})}/></td>
        <td>{s.order_qty > 0 && s.stock_qty <= s.min_qty ? <Status kind="warning">{s.order_qty}</Status> : '—'}</td><td>{s.note || ''}</td>
      </tr>)}</tbody>
    </table></div> : <Empty text="Chưa có danh sách đặt hàng"/>}</Async>
  </Panel>;
}
