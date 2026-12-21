import {useState} from 'react';
import {Plus} from 'lucide-react';
import {isOwner, ROLE_LABEL, type Role, type User} from '../api';
import {useApp} from '../App';
import {Async, Btn, Field, Group, PageTitle, Panel, Row, Segmented, Sheet, SheetAction, Status, Switch, useAction, useData} from '../ui';

type Form = {id: number; username: string; full_name: string; password: string; role: Role; hourly_rate: number};
const ROLES: [Role, string][] = [['staff', 'Nhân viên'], ['cashier', 'Thu ngân'], ['manager', 'Leader'], ['admin', 'Chủ quán']];

export default function Team() {
  const {user: me} = useApp();
  const q = useData<{items: User[]}>('team');
  const [form, setForm] = useState<Form | null>(null);
  const isNew = form?.id === 0;
  const owner = isOwner(me.role); // a leader manages everyone except owner accounts
  const canEdit = (u: User) => owner || u.role !== 'admin';

  const create = useAction('team_create', {success: 'Đã tạo tài khoản', after: () => setForm(null)});
  const update = useAction('team_update', {success: 'Đã cập nhật', after: () => setForm(null)});
  const toggle = useAction('team_toggle', {success: 'Đã đổi trạng thái'});

  const open = (u?: User) => setForm({id: u?.id || 0, username: u?.username || '', full_name: u?.full_name || '', password: '', role: u?.role || 'staff', hourly_rate: Number(u?.hourly_rate || 0)});
  const set = (patch: Partial<Form>) => setForm(f => f && {...f, ...patch});
  const valid = form && form.full_name.trim() && (!isNew || (form.username.length >= 3 && form.password.length >= 10));

  return <>
    <PageTitle label="NHÂN SỰ" title="Tài khoản nhân viên" desc="Tạo, sửa, khóa tài khoản và đặt lại mật khẩu. Hình thức lương (part-time / full-time) chỉnh ở Bảng lương."
      action={<Btn onClick={() => open()}><Plus size={17}/> Tạo tài khoản</Btn>}/>
    <Panel title="Nhân viên trong hệ thống">
      <Async q={q}>
        <div className="table-scroll"><table>
          <thead><tr><th>Nhân viên</th><th>Tên đăng nhập</th><th>Vai trò</th><th>Lương</th><th>Đăng nhập</th><th></th></tr></thead>
          <tbody>{q.data?.items.map(u =>
            <tr key={u.id}>
              <td className="cell-strong">{u.full_name}</td>
              <td>{u.username}</td>
              <td><Status>{ROLE_LABEL[u.role]}</Status></td>
              <td>{u.pay_type === 'full' ? 'Full-time' : 'Part-time'}</td>
              <td>{u.id === me.id ? <Status kind="ok">Bạn</Status> : !canEdit(u) ? '—' : <Switch on={!!Number(u.is_active)} onChange={v => toggle.mutate({id: u.id, is_active: v})}/>}</td>
              <td>{canEdit(u) && <Btn variant="outline" onClick={() => open(u)}>Sửa</Btn>}</td>
            </tr>)}
          </tbody>
        </table></div>
      </Async>
    </Panel>

    <Sheet open={!!form} title={isNew ? 'Tạo tài khoản' : 'Sửa nhân viên'} onClose={() => setForm(null)}
      action={<SheetAction disabled={!valid} onClick={() => form && (isNew ? create : update).mutate(form)}>Lưu</SheetAction>}>
      {form && <>
        <Group>
          {isNew && <Field label="Tên đăng nhập"><input value={form.username} onChange={e => set({username: e.target.value})} placeholder="vd: thungan01"/></Field>}
          <Field label="Họ tên"><input value={form.full_name} onChange={e => set({full_name: e.target.value})}/></Field>
          <Field label={isNew ? 'Mật khẩu' : 'Đặt lại mật khẩu'}>
            <input type="password" autoComplete="new-password" value={form.password} onChange={e => set({password: e.target.value})} placeholder={isNew ? 'Ít nhất 10 ký tự' : 'Để trống nếu giữ nguyên'}/>
          </Field>
        </Group>
        <Group title="Vai trò" footer="Thu ngân: order theo bàn, xem hóa đơn và lương của mình. Leader: quản lý toàn bộ vận hành — lịch làm, chấm công (thêm / sửa / xóa ca), lương, OT, kho, công thức, tài khoản nhân viên. Chủ quán: thêm trang Tiền quán (doanh thu, lãi, cổ đông), giá vốn và cài đặt quán, ngân hàng.">
          <div style={{padding: 10}}><Segmented value={form.role} onChange={role => set({role})} options={owner ? ROLES : ROLES.filter(([r]) => r !== 'admin')}/></div>
        </Group>
        {!isNew && <Group><Row title="Tài khoản bị khóa sẽ bị đăng xuất khỏi web và app."/></Group>}
      </>}
    </Sheet>
  </>;
}
