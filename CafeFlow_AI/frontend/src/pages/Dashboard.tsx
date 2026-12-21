import {Link, NavLink} from 'react-router-dom';
import {Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {ArrowRight, ClipboardList, Clock, Coffee, FileText, Package, ShoppingBasket, ShoppingCart, TrendingUp, Wallet} from 'lucide-react';
import {money, number, type Dashboard as Stats} from '../api';
import {useApp} from '../App';
import {Async, Empty, PageTitle, Panel, Stat, Status, useData} from '../ui';
import {OrderTable} from './Orders';
import {OnShiftPanel, ShiftCard} from './Attendance';

export default function Dashboard() {
  const {user} = useApp();
  const q = useData<{stats: Stats}>('overview');
  const s = q.data?.stats;
  const mine = s?.scope === 'mine'; // cashier: only own figures
  const hours = (s?.hourly || []).map(h => ({name: `${h.hour}h`, value: Number(h.revenue)}));

  return <>
    <PageTitle label="TỔNG QUAN" title={mine ? `Chào ${user.full_name.split(' ').pop()}, ca hôm nay` : 'Hôm nay ở quán'}
      desc={mine ? 'Số liệu các hóa đơn bạn tạo trong ngày.' : 'Doanh thu, hóa đơn, kho và nhân viên đang trong ca — cập nhật theo giao dịch thực tế.'}/>
    <div className="quick-actions">
      <Link to="/pos" className="quick-action primary"><ShoppingCart size={22}/><span><strong>Bán hàng</strong><small>Chọn bàn, gọi món, thanh toán</small></span></Link>
      <Link to="/orders" className="quick-action"><FileText size={22}/><span><strong>Hóa đơn</strong><small>Xem lại, in bill</small></span></Link>
      <Link to="/daily" className="quick-action"><ClipboardList size={22}/><span><strong>{mine ? 'Chi tiêu' : 'Báo cáo ca'}</strong><small>{mine ? 'Ghi khoản chi trong ca' : 'Két, chi tiêu, chốt ca'}</small></span></Link>
      <Link to="/attendance" className="quick-action"><Clock size={22}/><span><strong>Chấm công</strong><small>Giờ vào ra, mã QR</small></span></Link>
    </div>

    <Async q={q}>{s && <>      <div className="stats-grid">
        <Stat label={mine ? 'Doanh thu của bạn' : 'Doanh thu hôm nay'} value={money(s.revenue)} icon={Wallet} hint={`Hôm qua: ${money(s.revenue_yesterday)}`}/>
        <Stat label="Số hóa đơn" value={number(s.orders)} icon={ShoppingBasket} hint="Giao dịch trong ngày"/>
        {s.gross_profit_today === null // only the owner sees profit
          ? <Stat label="Món đang bán" value={number(s.menu_count)} icon={Coffee} hint="Trong thực đơn"/>
          : <Stat label="Lãi gộp ước tính" value={money(s.gross_profit_today)} icon={TrendingUp} hint="Chưa gồm chi phí vận hành"/>}
        <Stat label="Cảnh báo tồn kho" value={number(s.low_stock)} icon={Package} hint="Nguyên liệu dưới ngưỡng"/>
      </div>

      <div className="two-cols">
        <ShiftCard open={s.my_shift}/>
        {mine ? <Panel title="Bàn phục vụ" subtitle="Chọn bàn ở màn hình Bán hàng khi khách ngồi tại quán"><NavLink className="btn btn-primary" to="/pos">Bán hàng</NavLink></Panel> : <OnShiftPanel people={s.on_shift}/>}
      </div>

      <div className="two-cols">
        <Panel title="Doanh thu theo giờ hôm nay" subtitle="Các hóa đơn đã thanh toán">
          <div className="chart-area">
            {hours.length ? (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={hours}>
                  <defs><linearGradient id="coffeeArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c9833a" stopOpacity={.35}/><stop offset="95%" stopColor="#c9833a" stopOpacity={0}/></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="#eee5d9"/>
                  <XAxis dataKey="name" tick={{fontSize: 11}}/>
                  <YAxis tick={{fontSize: 10}} tickFormatter={v => `${Math.round(v / 1000)}k`}/>
                  <Tooltip formatter={v => money(Number(v))}/>
                  <Area type="monotone" dataKey="value" stroke="#92532e" strokeWidth={3} fill="url(#coffeeArea)"/>
                </AreaChart>
              </ResponsiveContainer>
            ) : <Empty text="Chưa có hóa đơn hôm nay"/>}
          </div>
        </Panel>
        <Panel title="Món bán chạy" subtitle="Tổng hợp từ hóa đơn đã thanh toán">
          <div className="rank-list">
            {s.top_items.length ? s.top_items.map((x, i) =>
              <div className="rank-item" key={x.item_name}><span className="rank-num">0{i + 1}</span><div className="rank-name">{x.item_name}</div><strong>{number(x.qty)} ly</strong></div>
            ) : <Empty text="Chưa có số liệu bán hàng"/>}
          </div>
        </Panel>
      </div>

      {s.low_items.length > 0 &&
        <Panel title="Nguyên liệu cần nhập" right={<NavLink className="text-link" to="/ingredients">Xem kho <ArrowRight size={15}/></NavLink>}>
          {s.low_items.map(x =>
            <div className="rank-item" key={x.id}><div className="rank-name">{x.name}</div><Status kind="warning">{number(x.stock_qty)} {x.unit}</Status></div>)}
        </Panel>}

      <Panel title={mine ? 'Hóa đơn bạn vừa tạo' : 'Hóa đơn mới nhất'} right={<NavLink className="text-link" to="/orders">Xem tất cả <ArrowRight size={15}/></NavLink>}>
        <OrderTable orders={s.recent}/>
      </Panel>
    </>}</Async>
  </>;
}
