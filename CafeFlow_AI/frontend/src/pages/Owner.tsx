import {useState} from 'react';
import {Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {Crown, Download, PiggyBank, Receipt, TrendingUp, Users, Wallet} from 'lucide-react';
import {API_ROOT, money, number, thisMonth} from '../api';
import {Async, Empty, Group, PageTitle, Panel, Row, Stat, useData} from '../ui';

type Summary = {
  totals: {bills: number; gross: number; discount: number; revenue: number; cost: number; cash: number; transfer: number; expenses: number; expenses_ket: number;
    expenses_dp: number; payroll: number; hours: number; penalty: number; shareholder: number; shareholder_bills: number; profit: number};
  discounts: {reason: string; bills: number; value: number}[];
  shareholder_bills: {id: number; created_at: string; table_label: string | null; value: number; full_name: string}[];
  expense_items: {description: string; times: number; total: number}[];
  days: {day: string; revenue: number; cost: number; expenses: number; bills: number}[];
  top: {item_name: string; qty: number; revenue: number}[];
  payroll: {user_id: number; full_name: string; pay_type: 'part' | 'full'; cong: number; hours: number; salary: number; allowance: number; ot_pay: number; bonus: number; extra_allowance: number; deduction: number; penalty: number; net: number}[];
  best_by_month: {month: string; item_name: string; qty: number; revenue: number; total_qty: number; runner_up: string | null}[];
};
const k = (v: number) => `${Math.round(v / 1000)}k`;

/** Owner only: revenue, where the money goes (ingredients, expenses, payroll, shareholder bills) and the profit left. */
export default function Owner() {
  const [month, setMonth] = useState(thisMonth());
  const q = useData<Summary>('owner_summary', {month}, true, 60000);
  const s = q.data, t = s?.totals;
  const label = `${month.slice(5)}/${month.slice(0, 4)}`;
  const pct = (v: number) => t && Number(t.revenue) ? ` · ${(Number(v) / Number(t.revenue) * 100).toFixed(1)}%` : '';

  return <>
    <PageTitle label="OWNER OVERVIEW" title={<>Tiền quán <em>tháng {label}.</em></>}
      desc="Doanh thu, tiền NVL, chi tiêu, lương nhân viên, bill cổ đông và lãi còn lại. Tự cập nhật mỗi phút."
      action={<><input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)}/>
        <a className="btn btn-outline" href={`${API_ROOT}?action=revenue_export&month=${month}`}><Download size={16}/> Doanh thu</a>
        <a className="btn btn-primary" href={`${API_ROOT}?action=payroll_export&month=${month}`}><Download size={16}/> Bảng lương</a></>}/>
    <Async q={q}>
      {t && s && <>
        <div className="stats-grid">
          <Stat label="Doanh thu" value={money(t.revenue)} icon={TrendingUp} hint={`${number(t.bills)} bill · TM ${k(t.cash)} · CK ${k(t.transfer)}`}/>
          <Stat label="Lương nhân viên" value={money(t.payroll)} icon={Users} hint={`${number(t.hours)} giờ · phạt trễ ${k(t.penalty)}`}/>
          <Stat label="Bill cổ đông" value={money(t.shareholder)} icon={Crown} hint={`${t.shareholder_bills} bill miễn phí`}/>
          <Stat label="Lãi ròng ước tính" value={money(t.profit)} icon={PiggyBank} hint={`Biên lãi${pct(t.profit) || ' —'}`}/>
        </div>

        <div className="two-cols">
          <Group title="Dòng tiền trong tháng" footer="Giá vốn tính theo công thức × đơn giá nguyên liệu. Lương tính real time, đã trừ phạt trễ.">
            <Row title="Tiền món (trước giảm giá)" detail={money(t.gross)}/>
            <Row title="Giảm giá / miễn phí" detail={`−${money(t.discount)}`}/>
            <Row title={<strong>Doanh thu thực</strong>} detail={<strong>{money(t.revenue)}</strong>}/>
            <Row title="Giá vốn nguyên liệu" detail={`−${money(t.cost)}${pct(t.cost)}`}/>
            <Row title="Chi tiêu (két + dự phòng)" detail={`−${money(t.expenses)}${pct(t.expenses)}`} sub={`Két ${money(t.expenses_ket)} · Dự phòng ${money(t.expenses_dp)}`}/>
            <Row title="Lương nhân viên" detail={`−${money(t.payroll)}${pct(t.payroll)}`}/>
            <Row title={<strong>Lãi ròng</strong>} detail={<strong className={t.profit < 0 ? 'text-bad' : 'text-ok'}>{money(t.profit)}</strong>}/>
          </Group>
          <Panel title="Doanh thu và chi phí theo ngày">
            {s.days.length ? <ResponsiveContainer width="100%" height={300}>
              <BarChart data={s.days.map(d => ({name: d.day.slice(8, 10), 'Doanh thu': Number(d.revenue), 'Giá vốn': Number(d.cost), 'Chi tiêu': Number(d.expenses)}))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false}/>
                <XAxis dataKey="name" tick={{fontSize: 11}}/>
                <YAxis tickFormatter={k} tick={{fontSize: 11}} width={48}/>
                <Tooltip formatter={v => money(Number(v))}/>
                <Legend/>
                <Bar dataKey="Doanh thu" fill="#5A2E1F" radius={[4, 4, 0, 0]}/>
                <Bar dataKey="Giá vốn" fill="#C2692A" radius={[4, 4, 0, 0]}/>
                <Bar dataKey="Chi tiêu" fill="#E5B887" radius={[4, 4, 0, 0]}/>
              </BarChart>
            </ResponsiveContainer> : <Empty text="Chưa có doanh thu"/>}
          </Panel>
        </div>

        <div className="two-cols">
          <Panel title={`Lương nhân viên · ${money(t.payroll)}`}>
            {s.payroll.length ? <div className="table-scroll"><table>
              <thead><tr><th>Nhân viên</th><th>Công · Giờ</th><th>Lương</th><th>PC + thưởng</th><th>OT</th><th>Trừ</th><th>Thực lĩnh</th></tr></thead>
              <tbody>{s.payroll.map(p => <tr key={p.user_id}><td className="cell-strong">{p.full_name}<div className="row-sub">{p.pay_type === 'full' ? 'Full-time' : 'Part-time'}</div></td>
                <td>{number(p.cong)} · {number(p.hours)}h</td><td>{money(p.salary)}</td><td>{money(Number(p.allowance) + Number(p.extra_allowance) + Number(p.bonus))}</td>
                <td>{Number(p.ot_pay) ? money(p.ot_pay) : '—'}</td><td className={Number(p.penalty) + Number(p.deduction) ? 'text-bad' : ''}>{Number(p.penalty) + Number(p.deduction) ? money(Number(p.penalty) + Number(p.deduction)) : '—'}</td>
                <td className="cell-strong">{money(p.net)}</td></tr>)}</tbody>
            </table></div> : <Empty text="Chưa có lương"/>}
          </Panel>
          <Panel title={`Bill cổ đông · ${money(t.shareholder)}`}>
            {s.shareholder_bills.length ? <div className="table-scroll"><table>
              <thead><tr><th>Ngày</th><th>Bill</th><th>Bàn</th><th>Giá trị</th><th>Thu ngân</th></tr></thead>
              <tbody>{s.shareholder_bills.map(b => <tr key={b.id}><td>{b.created_at.slice(8, 10)}/{b.created_at.slice(5, 7)} {b.created_at.slice(11, 16)}</td>
                <td>{String(b.id).padStart(6, '0')}</td><td>{b.table_label || 'Mang đi'}</td><td className="cell-strong">{money(b.value)}</td><td>{b.full_name}</td></tr>)}</tbody>
            </table></div> : <Empty text="Không có bill cổ đông"/>}
          </Panel>
        </div>

        <div className="two-cols">
          <Group title="Giảm giá theo lý do">
            {s.discounts.length ? s.discounts.map(d => <Row key={d.reason} title={d.reason} sub={`${d.bills} bill`} detail={money(d.value)}/>) : <Row title="Không có"/>}
          </Group>
          <Group title="Chi tiêu nhiều nhất">
            {s.expense_items.length ? s.expense_items.map(e => <Row key={e.description} title={e.description} sub={`${e.times} lần`} detail={money(e.total)}/>) : <Row title="Không có"/>}
          </Group>
        </div>

        <div className="two-cols">
          <Panel title={`Món bán nhiều nhất tháng ${label} (theo số ly)`}>
            <div className="table-scroll"><table>
              <thead><tr><th>#</th><th>Món</th><th>Số ly</th><th>Doanh thu</th></tr></thead>
              <tbody>{s.top.map((x, i) => <tr key={x.item_name}><td>{i + 1}</td><td className="cell-strong">{x.item_name}</td><td>{number(x.qty)}</td><td>{money(x.revenue)}</td></tr>)}</tbody>
            </table></div>
          </Panel>
          <Panel title="Món bán chạy nhất từng tháng">
            {s.best_by_month.length ? <div className="table-scroll"><table>
              <thead><tr><th>Tháng</th><th>Món số 1</th><th>Số ly</th><th>Tỉ lệ</th><th>Hạng 2</th></tr></thead>
              <tbody>{s.best_by_month.map(b => <tr key={b.month}><td>{b.month.slice(5)}/{b.month.slice(0, 4)}</td><td className="cell-strong">{b.item_name}</td>
                <td>{number(b.qty)}</td><td>{(Number(b.qty) / Number(b.total_qty) * 100).toFixed(1)}%</td><td>{b.runner_up || '—'}</td></tr>)}</tbody>
            </table></div> : <Empty text="Chưa có dữ liệu"/>}
          </Panel>
        </div>
        <p className="row-sub" style={{display: 'flex', gap: 6, alignItems: 'center'}}><Wallet size={14}/><Receipt size={14}/> Bill cổ đông = bill giảm giá với lý do "Cổ đông" khi thanh toán.</p>
      </>}
    </Async>
  </>;
}
