import {useEffect, useState} from 'react';
import {Banknote, CheckCircle2, Copy, Download, Landmark, Plus, Receipt as ReceiptIcon, Trash2, Wallet} from 'lucide-react';
import {API_ROOT, billNo, isLead, isoDay, money, type DailyReport, type Expense} from '../api';
import {useApp} from '../App';
import {Async, Btn, Empty, Field, Group, PageTitle, Panel, Row, Segmented, Sheet, SheetAction, Stat, Status, useAction, useAsk, useData, useToast} from '../ui';

type Source = 'ket' | 'du_phong';
const SOURCE_LABEL: Record<Source, string> = {ket: 'Tiền két', du_phong: 'Quỹ dự phòng'};

/** Form to record money spent today (everyone). */
function ExpenseSheet({open, day, onClose}: {open: boolean; day: string; onClose: () => void}) {
  const [v, setV] = useState({amount: 0, description: '', source: 'ket' as Source});
  const save = useAction('expense_add', {success: 'Đã ghi khoản chi', after: () => { setV({amount: 0, description: '', source: v.source}); onClose(); }});
  return (
    <Sheet open={open} title="Ghi khoản chi" onClose={onClose}
      action={<SheetAction disabled={!v.amount || !v.description.trim() || save.isPending} onClick={() => save.mutate({...v, day})}>Lưu</SheetAction>}>
      <Group footer="Chi từ quỹ dự phòng sẽ được refill (bù lại) từ tiền mặt khi chốt ca.">
        <div style={{padding: 10}}><Segmented value={v.source} onChange={source => setV({...v, source})} options={[['ket', 'Tiền két'], ['du_phong', 'Quỹ dự phòng']]}/></div>
        <Field label="Số tiền (₫)"><input type="number" min={0} step={1000} value={v.amount || ''} onChange={e => setV({...v, amount: Number(e.target.value)})} placeholder="354000"/></Field>
        <Field label="Nội dung"><input value={v.description} maxLength={200} onChange={e => setV({...v, description: e.target.value})} placeholder="Nhận trái cây, Kamereo…"/></Field>
      </Group>
    </Sheet>
  );
}

function ExpenseList({items, canDelete}: {items: Expense[]; canDelete: (e: Expense) => boolean}) {
  const ask = useAsk();
  const remove = useAction<{id: number}>('expense_delete', {success: 'Đã xóa khoản chi'});
  if (!items.length) return <Empty text="Chưa có khoản chi"/>;
  return <Group>{items.map(e =>
    <Row key={e.id} title={e.description} sub={`${SOURCE_LABEL[e.source]} · ${e.full_name}`}
      right={<><strong>{money(e.amount)}</strong>{canDelete(e) && <button className="icon-btn" aria-label="Xóa" onClick={async () => { if (await ask({title: 'Xóa khoản chi này?', ok: 'Xóa', danger: true})) remove.mutate({id: e.id}); }}><Trash2 size={16}/></button>}</>}/>)}
  </Group>;
}

export default function Daily() {
  const {user} = useApp();
  const [adding, setAdding] = useState(false);
  if (!isLead(user.role)) return <CashierView adding={adding} setAdding={setAdding}/>;
  return <LeadView adding={adding} setAdding={setAdding}/>;
}

/** Cashier: only today's expenses. */
function CashierView({adding, setAdding}: {adding: boolean; setAdding: (v: boolean) => void}) {
  const {user} = useApp();
  const today = isoDay(new Date());
  const q = useData<{items: Expense[]}>('expenses');
  return <>
    <PageTitle label="DAILY EXPENSES" title={<>Chi tiêu <em>hôm nay.</em></>} desc="Ghi lại mọi khoản chi lấy từ két hoặc quỹ dự phòng. Leader sẽ chốt cuối ca."
      action={<Btn onClick={() => setAdding(true)}><Plus size={17}/> Ghi khoản chi</Btn>}/>
    <Panel title="Khoản chi trong ngày"><Async q={q}><ExpenseList items={q.data?.items || []} canDelete={e => e.created_by === user.id}/></Async></Panel>
    <ExpenseSheet open={adding} day={today} onClose={() => setAdding(false)}/>
  </>;
}

/** Leader / owner: the whole report, cash count and closing. */
function LeadView({adding, setAdding}: {adding: boolean; setAdding: (v: boolean) => void}) {
  const toast = useToast();
  const [day, setDay] = useState(isoDay(new Date()));
  const [closing, setClosing] = useState(false);
  const q = useData<{report: DailyReport}>('daily_report', {day});
  const r = q.data?.report;
  const copy = async () => { if (r) { await navigator.clipboard.writeText(r.text); toast('Đã sao chép báo cáo — dán vào nhóm Zalo'); } };

  return <>
    <PageTitle label="DAILY SHIFT REPORT" title={<>Báo cáo <em>ca tổng.</em></>}
      desc="Tự tính từ hóa đơn: doanh thu, chuyển khoản, tiền mặt, bill giảm giá. Chỉ cần ghi khoản chi và đếm tiền khi chốt."
      action={<><input type="date" value={day} max={isoDay(new Date())} onChange={e => e.target.value && setDay(e.target.value)}/>
        <Btn variant="outline" onClick={() => setAdding(true)}><Plus size={17}/> Khoản chi</Btn>
        <a className="btn btn-primary" href={`${API_ROOT}?action=revenue_export&month=${day.slice(0, 7)}`} title="Doanh thu cả tháng của ngày đang chọn"><Download size={17}/> Excel tháng {day.slice(5, 7)}</a></>}/>
    <Async q={q}>{r && <>
      <div className="stats-grid">
        <Stat label="Doanh thu" value={money(r.revenue)} icon={ReceiptIcon} hint={`${r.orders} hóa đơn · giảm ${money(r.discount)}`}/>
        <Stat label="Tiền mặt" value={money(r.cash)} icon={Banknote} hint={`Còn lại sau chi: ${money(r.remain)}`}/>
        <Stat label={r.bank1_name} value={money(r.bank1)} icon={Landmark} hint={r.bank2 ? `${r.bank2_name}: ${money(r.bank2)}` : 'Chuyển khoản'}/>
        <Stat label="Tổng chi" value={money(r.total_spent)} icon={Wallet} hint={`Két ${money(r.chi_ket)} · Dự phòng ${money(r.chi_dp)}`}/>
      </div>

      <div className="two-cols">
        <div>
          <Panel title="Bill giảm giá" subtitle={`${r.bills.length} bill · ${money(r.discount)}`}>
            {r.bills.length ? <div className="table-scroll"><table>
              <thead><tr><th>Số bill</th><th>Bàn</th><th>Giảm</th><th>Lý do</th><th>Nhân viên</th></tr></thead>
              <tbody>{r.bills.map(b => <tr key={b.id}><td className="cell-strong">{billNo(b.id)}</td><td>{b.table_label || 'Mang đi'}</td>
                <td>{b.discount_percent ? `${b.discount_percent}% · ` : ''}{money(b.discount)}</td><td>{b.discount_reason}</td><td>{b.full_name}</td></tr>)}</tbody>
            </table></div> : <Empty text="Không có bill giảm giá"/>}
          </Panel>
          {r.cancelled.length > 0 && <Panel title="Bill hủy">
            <Group>{r.cancelled.map(c => <Row key={c.id} title={`Bill ${billNo(c.id)}`} sub={c.cancel_reason || ''} detail={money(c.total)}/>)}</Group>
          </Panel>}
          <Panel title="Khoản chi" subtitle={`Két ${money(r.chi_ket)} · Dự phòng ${money(r.chi_dp)}`}>
            <ExpenseList items={r.expenses} canDelete={() => true}/>
          </Panel>
        </div>

        <div>
          <Panel title="Tiền mặt & quỹ" right={r.closed ? <Status kind="ok">Đã chốt</Status> : <Status kind="warning">Chưa chốt</Status>}>
            <Group>
              <Row title="Tiền trong két (đầu ca)" detail={money(r.opening_cash)}/>
              <Row title="Tiền mặt bán được" detail={money(r.cash)}/>
              <Row title="Chi két" detail={`−${money(r.chi_ket)}`}/>
              <Row title={`Dự phòng ${money(r.reserve)} · đã chi`} detail={`−${money(r.chi_dp)}`}/>
              <Row title="RF TDP (refill dự phòng từ tiền mặt)" detail={money(r.refill)}/>
              <Row title={<strong>Còn lại</strong>} detail={<strong>{money(r.remain)}</strong>}/>
              <Row title="Két phải có" detail={money(r.expected_drawer)}/>
              <Row title="Tiền đếm được" detail={r.counted_cash === null ? '—' : money(r.counted_cash)}/>
              <Row title="Dư / thiếu" detail={r.surplus === null ? '—' : <span className={r.surplus < 0 ? 'text-bad' : 'text-ok'}>{money(r.surplus)}</span>}/>
            </Group>
            {r.closed && <p className="muted fineprint">Chốt bởi {r.closed.closed_by_name} lúc {r.closed.closed_at.slice(11, 16)} {r.closed.note ? `· ${r.closed.note}` : ''}</p>}
            <Btn full onClick={() => setClosing(true)}><CheckCircle2 size={17}/> {r.closed ? 'Chốt lại ca' : 'Đếm tiền & chốt ca'}</Btn>
          </Panel>
          <Panel title="Báo cáo gửi nhóm" right={<Btn variant="outline" onClick={copy}><Copy size={16}/> Sao chép</Btn>}>
            <pre className="report-text">{r.text}</pre>
          </Panel>
        </div>
      </div>
      <CloseSheet open={closing} r={r} onClose={() => setClosing(false)}/>
    </>}</Async>
    <ExpenseSheet open={adding} day={day} onClose={() => setAdding(false)}/>
  </>;
}

function CloseSheet({open, r, onClose}: {open: boolean; r: DailyReport; onClose: () => void}) {
  const [v, setV] = useState({opening_cash: r.opening_cash, counted_cash: '' as number | '', note: ''});
  useEffect(() => { if (open) setV({opening_cash: r.opening_cash, counted_cash: r.counted_cash ?? '', note: ''}); }, [open, r]);
  const close = useAction('daily_close', {success: 'Đã chốt ca và refill dự phòng', after: onClose, params: {day: r.day}});
  const expected = v.opening_cash + r.remain;
  return (
    <Sheet open={open} title={`Chốt ca ${r.day.slice(8)}/${r.day.slice(5, 7)}`} onClose={onClose}
      action={<SheetAction disabled={close.isPending} onClick={() => close.mutate({...v, counted_cash: v.counted_cash === '' ? null : v.counted_cash})}>Chốt</SheetAction>}>
      <Group footer={`Lấy ${money(r.refill)} từ tiền mặt bỏ lại quỹ dự phòng cho đủ ${money(r.reserve)}. Két phải có ${money(expected)}.`}>
        <Field label="Tiền két đầu ca"><input type="number" min={0} step={1000} value={v.opening_cash} onChange={e => setV({...v, opening_cash: Number(e.target.value)})}/></Field>
        <Field label="Tiền đếm được"><input type="number" min={0} step={1000} value={v.counted_cash} onChange={e => setV({...v, counted_cash: e.target.value === '' ? '' : Number(e.target.value)})} placeholder={String(expected)}/></Field>
        <Field label="Ghi chú"><input value={v.note} maxLength={500} onChange={e => setV({...v, note: e.target.value})} placeholder="Tips, chênh lệch…"/></Field>
      </Group>
      {v.counted_cash !== '' && <p className="muted" style={{padding: '0 16px'}}>Dư / thiếu: <b>{money(Number(v.counted_cash) - expected)}</b></p>}
    </Sheet>
  );
}
