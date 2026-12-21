import {useState} from 'react';
import {Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {Ban, ShoppingBasket, TrendingUp, Wallet} from 'lucide-react';
import {isOwner, isoDay, money, number, PAYMENT_LABEL, type Report} from '../api';
import {useApp} from '../App';
import {Btn, Empty, Field, Group, PageTitle, Panel, Row, Segmented, Stat, useData} from '../ui';

type Preset = 'today' | '7d' | 'month' | 'custom';

export default function Reports() {
  const owner = isOwner(useApp().user.role); // cost and profit are owner-only
  const today = isoDay(new Date());
  const [preset, setPreset] = useState<Preset>('month');
  const [custom, setCustom] = useState({from: today.slice(0, 8) + '01', to: today});
  const range = {
    today: {from: today, to: today},
    '7d': {from: isoDay(new Date(Date.now() - 6 * 86400000)), to: today},
    month: {from: today.slice(0, 8) + '01', to: today},
    custom,
  }[preset];

  const q = useData<Report>('reports', range);
  const rows = q.data?.items || [];
  const sum = (key: 'revenue' | 'gross_profit' | 'orders') => rows.reduce((s, x) => s + Number(x[key]), 0);

  const exportCsv = () => {
    const lines = owner
      ? [['Ngày', 'Số đơn', 'Doanh thu', 'Giá vốn', 'Lãi gộp'], ...rows.map(x => [x.day, x.orders, x.revenue, x.cost, x.gross_profit])]
      : [['Ngày', 'Số đơn', 'Doanh thu'], ...rows.map(x => [x.day, x.orders, x.revenue])];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff', lines.map(l => l.join(',')).join('\n')], {type: 'text/csv'}));
    link.download = `cafeflow_${range.from}_${range.to}.csv`;
    link.click();
  };

  return <>
    <PageTitle label="PERFORMANCE INSIGHTS" title={<>Những con số <em>biết kể chuyện.</em></>} desc="Báo cáo doanh thu và lãi gộp ước tính theo khoảng thời gian."
      action={<Btn variant="outline" onClick={exportCsv}>Xuất CSV</Btn>}/>
    <div className="toolbar">
      <Segmented value={preset} onChange={setPreset} options={[['today', 'Hôm nay'], ['7d', '7 ngày'], ['month', 'Tháng này'], ['custom', 'Tùy chọn']]}/>
    </div>
    {preset === 'custom' && <div style={{maxWidth: 480}}><Group>
      <Field label="Từ ngày"><input type="date" value={custom.from} max={custom.to} onChange={e => setCustom({...custom, from: e.target.value})}/></Field>
      <Field label="Đến ngày"><input type="date" value={custom.to} min={custom.from} onChange={e => setCustom({...custom, to: e.target.value})}/></Field>
    </Group></div>}

    <div className="stats-grid">
      <Stat label="Tổng doanh thu" value={money(sum('revenue'))} icon={Wallet}/>
      {owner && <Stat label="Lãi gộp ước tính" value={money(sum('gross_profit'))} icon={TrendingUp}/>}
      <Stat label="Tổng số đơn" value={number(sum('orders'))} icon={ShoppingBasket}/>
      <Stat label="Đơn đã hủy" value={number(q.data?.cancelled.orders)} icon={Ban} hint={money(q.data?.cancelled.value)}/>
    </div>

    <Panel title="Xu hướng doanh thu" subtitle="Theo từng ngày đã phát sinh đơn">
      {rows.length ? <ResponsiveContainer width="100%" height={280}>
        <BarChart data={rows.slice().reverse()}>
          <CartesianGrid vertical={false} stroke="#eee5d9"/>
          <XAxis dataKey="day" tick={{fontSize: 11}}/>
          <YAxis tickFormatter={v => `${Math.round(v / 1000)}k`} tick={{fontSize: 10}}/>
          <Tooltip formatter={v => money(Number(v))}/>
          <Bar dataKey="revenue" fill="#92532e" radius={[6, 6, 0, 0]}/>
        </BarChart>
      </ResponsiveContainer> : <Empty text="Chưa có dữ liệu trong khoảng này"/>}
    </Panel>

    <div className="two-cols">
      <Panel title="Món bán chạy">
        <Group>{q.data?.top_items.map((x, i) => <Row key={x.item_name} title={`${i + 1}. ${x.item_name}`} sub={money(x.revenue)} detail={`${number(x.qty)} ly`}/>)}</Group>
      </Panel>
      <Panel title="Phương thức thanh toán">
        <Group>{q.data?.payments.map(p => <Row key={p.payment_method} title={PAYMENT_LABEL[p.payment_method]} sub={`${p.orders} đơn`} detail={money(p.revenue)}/>)}</Group>
      </Panel>
    </div>

    <Panel title="Báo cáo chi tiết">
      {rows.length ? <div className="table-scroll"><table>
        <thead><tr><th>Ngày</th><th>Số đơn</th><th>Doanh thu</th>{owner && <><th>Giá vốn</th><th>Lãi gộp</th></>}</tr></thead>
        <tbody>{rows.map(x => <tr key={x.day}><td>{x.day}</td><td>{x.orders}</td><td>{money(x.revenue)}</td>{owner && <><td>{money(x.cost)}</td><td className="cell-strong">{money(x.gross_profit)}</td></>}</tr>)}</tbody>
      </table></div> : <Empty/>}
    </Panel>
    {owner && <p className="fineprint">Lãi gộp ước tính theo giá vốn nguyên liệu tại thời điểm bán; chưa trừ nhân sự, mặt bằng, điện nước.</p>}
  </>;
}
