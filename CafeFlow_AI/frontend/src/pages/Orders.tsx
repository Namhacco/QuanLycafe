import {useState} from 'react';
import {Ban, Printer} from 'lucide-react';
import {api, isoDay, money, PAYMENT_LABEL, type Order, type Settings} from '../api';
import {useApp} from '../App';
import {Async, Btn, Empty, Loading, PageTitle, Panel, SearchBox, Segmented, Sheet, Status, cls, useAction, useAsk, useData} from '../ui';
import {useQuery} from '@tanstack/react-query';

/** Same table as the old UI. */
export function OrderTable({orders, onSelect}: {orders: Order[]; onSelect?: (id: number) => void}) {
  if (!orders.length) return <Empty text="Chưa có hóa đơn"/>;
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th>Mã hóa đơn</th><th>Thời gian</th><th>Thu ngân</th><th>Phục vụ</th><th>Thanh toán</th><th>Giá trị</th><th>Trạng thái</th></tr></thead>
        <tbody>
          {orders.map(o =>
            <tr key={o.id} className={onSelect ? 'click-row' : ''} onClick={() => onSelect?.(o.id)}>
              <td className="cell-strong">{o.order_code}</td>
              <td>{o.created_at}</td>
              <td>{o.full_name || '—'}</td>
              <td>{o.order_type === 'dine_in' ? `Bàn ${o.table_label || '—'}` : 'Mang đi'}</td>
              <td>{PAYMENT_LABEL[o.payment_method]}</td>
              <td className="cell-strong">{money(o.total)}</td>
              <td><Status kind={o.status === 'paid' ? 'ok' : 'bad'}>{o.status === 'paid' ? 'Đã thanh toán' : 'Đã hủy'}</Status></td>
            </tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** Printable receipt. */
export function Receipt({order, settings}: {order: Order; settings: Settings}) {
  const line = (label: string, value: string) => <div className="ln"><span>{label}</span><span>{value}</span></div>;
  return (
    <div className={cls('receipt print-area', order.status === 'cancelled' && 'cancelled')}>
      <h3>{settings.store_name || 'CafeFlow'}</h3>
      {settings.store_address && <div className="c">{settings.store_address}</div>}
      {settings.store_phone && <div className="c">ĐT: {settings.store_phone}</div>}
      <hr/>
      {line('Số HĐ', order.order_code)}
      {line('Thời gian', order.created_at)}
      {line('Thu ngân', order.full_name || '—')}
      {line('Phục vụ', order.order_type === 'dine_in' ? `Tại quán · Bàn ${order.table_label || '—'}` : 'Mang đi')}
      <hr/>
      {order.items?.map(x => <div key={x.id}><div>{x.item_name}</div>{line(`${x.quantity} × ${money(x.unit_price)}`, money(x.line_total))}</div>)}
      <hr/>
      {Number(order.discount) > 0 && line('Giảm giá', `−${money(order.discount)}`)}
      <div className="ln t"><span>TỔNG</span><span>{money(order.total)}</span></div>
      {line('Thanh toán', PAYMENT_LABEL[order.payment_method])}
      {order.transfer_reference && line('Mã GD (đã đối soát)', order.transfer_reference)}
      {order.payment_method === 'sandbox' && <div className="c">— ĐƠN DEMO · KHÔNG TÍNH DOANH THU —</div>}
      {order.cash_received != null && line('Khách đưa', money(order.cash_received))}
      {order.cash_received != null && line('Thối lại', money(Number(order.cash_received) - Number(order.total)))}
      {order.note && <div>Ghi chú: {order.note}</div>}
      {settings.wifi_password && <><hr/><div className="c">Wi-Fi: {settings.wifi_password}</div></>}
      {settings.receipt_footer && <><hr/><div className="c">{settings.receipt_footer}</div></>}
    </div>
  );
}

function OrderDetail({id, onClose}: {id: number | null; onClose: () => void}) {
  const {user} = useApp();
  const ask = useAsk();
  const q = useQuery({queryKey: ['order', id], queryFn: () => api<{item: Order; settings: Settings}>('order', undefined, {id: id!}), enabled: id !== null});
  const cancel = useAction<{id: number; reason: string}>('order_cancel', {success: 'Đã hủy hóa đơn và hoàn kho'});
  const order = q.data?.item;

  const onCancel = async () => {
    const reason = await ask({title: 'Hủy hóa đơn?', message: 'Nguyên liệu đã trừ sẽ được hoàn lại kho.', ok: 'Hủy hóa đơn', danger: true, input: 'Lý do hủy'});
    if (reason && order) cancel.mutate({id: order.id, reason});
  };

  return (
    <Sheet open={id !== null} title={order?.order_code || 'Hóa đơn'} onClose={onClose}>
      {!order ? <Loading/> : <>
        {order.status === 'cancelled' && <p className="error-note">Đã hủy lúc {order.cancelled_at} — {order.cancel_reason}</p>}
        <Receipt order={order} settings={q.data!.settings}/>
        <div className="grid-2" style={{marginTop: 16}}>
          <Btn variant="outline" onClick={() => window.print()}><Printer size={16}/> In hóa đơn</Btn>
          {user.role !== 'cashier' && order.status === 'paid' && <Btn variant="danger" onClick={onCancel}><Ban size={16}/> Hủy & hoàn kho</Btn>}
        </div>
      </>}
    </Sheet>
  );
}

const RANGES = {today: 0, '7d': 6, '30d': 29, all: -1};
type Range = keyof typeof RANGES;

export default function Orders() {
  const {user} = useApp();
  const [range, setRange] = useState<Range>('7d');
  const [status, setStatus] = useState<'' | 'paid' | 'cancelled'>('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<number | null>(null);

  const days = RANGES[range];
  const from = days < 0 ? undefined : isoDay(new Date(Date.now() - days * 86400000));
  const q = useData<{items: Order[]}>('orders', {from, status, q: search.trim()});
  const cashier = user.role === 'cashier';

  return <>
    <PageTitle label="TRANSACTIONS" title={cashier ? <>Hóa đơn <em>của tôi.</em></> : <>Lịch sử <em>hóa đơn.</em></>}
      desc={cashier ? 'Bạn chỉ thấy các hóa đơn do chính mình tạo.' : 'Theo dõi doanh số, phương thức thanh toán và chi tiết từng giao dịch.'}/>
    <Panel title="Danh sách hóa đơn" right={<SearchBox value={search} onChange={setSearch} placeholder="Mã hóa đơn hoặc số bàn"/>}>
      <div className="toolbar">
        <Segmented value={range} onChange={setRange} options={[['today', 'Hôm nay'], ['7d', '7 ngày'], ['30d', '30 ngày'], ['all', 'Tất cả']]}/>
        <Segmented value={status} onChange={setStatus} options={[['', 'Tất cả'], ['paid', 'Đã thanh toán'], ['cancelled', 'Đã hủy']]}/>
      </div>
      <Async q={q}><OrderTable orders={q.data?.items || []} onSelect={setSelected}/></Async>
    </Panel>
    <OrderDetail id={selected} onClose={() => setSelected(null)}/>
  </>;
}
