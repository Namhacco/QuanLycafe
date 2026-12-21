import {useState} from 'react';
import {number, type Movement} from '../api';
import {Async, Empty, PageTitle, Panel, Segmented, Status, useData} from '../ui';

const TYPES = {
  sale: {label: 'Bán hàng', kind: 'warning'},
  restock: {label: 'Nhập kho', kind: 'ok'},
  adjust: {label: 'Kiểm kê', kind: 'neutral'},
  cancel: {label: 'Hoàn kho', kind: 'ok'},
  waste: {label: 'Xuất hủy', kind: 'bad'},
} as const;

export default function Movements() {
  const q = useData<{items: Movement[]}>('movements');
  const [type, setType] = useState<'' | Movement['movement_type']>('');
  const rows = (q.data?.items || []).filter(x => !type || x.movement_type === type);

  return <>
    <PageTitle label="INVENTORY AUDIT" title={<>Nhật ký <em>biến động kho.</em></>} desc="Truy vết mọi lượt nhập, bán, kiểm kê và hoàn kho."/>
    <Panel title="300 biến động gần nhất" right={
      <Segmented value={type} onChange={setType} options={[['', 'Tất cả'], ['sale', 'Bán'], ['restock', 'Nhập'], ['adjust', 'Kiểm kê'], ['cancel', 'Hoàn']]}/>}>
      <Async q={q}>
        {rows.length ? <div className="table-scroll"><table>
          <thead><tr><th>Thời gian</th><th>Nguyên liệu</th><th>Loại</th><th>Thay đổi</th><th>Hóa đơn</th><th>Người thao tác</th><th>Ghi chú</th></tr></thead>
          <tbody>{rows.map(x => {
            const change = Number(x.change_qty);
            return (
              <tr key={x.id}>
                <td>{x.created_at}</td>
                <td className="cell-strong">{x.ingredient_name}</td>
                <td><Status kind={TYPES[x.movement_type].kind}>{TYPES[x.movement_type].label}</Status></td>
                <td className={change < 0 ? 'negative' : 'positive'}>{change > 0 ? '+' : ''}{number(change)} {x.unit}</td>
                <td>{x.order_id || '—'}</td>
                <td>{x.full_name}</td>
                <td>{x.note || '—'}</td>
              </tr>
            );
          })}</tbody>
        </table></div> : <Empty/>}
      </Async>
    </Panel>
  </>;
}
