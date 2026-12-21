import {useEffect, useState} from 'react';
import {Trash2} from 'lucide-react';
import {API_ROOT, isLead, isOwner, ROLE_LABEL, type CafeTable, type Settings} from '../api';
import {useApp} from '../App';
import {Btn, Field, Group, PageTitle, Panel, Row, Sheet, SheetAction, Status, useAction, useAsk, useData} from '../ui';

const STORE_FIELDS: [keyof Settings, string][] = [
  ['store_name', 'Tên quán'], ['store_address', 'Địa chỉ'], ['store_phone', 'Điện thoại'], ['wifi_password', 'Mật khẩu Wi-Fi'], ['receipt_footer', 'Lời chào cuối hóa đơn'],
];
const BANK_FIELDS: [keyof Settings, string][] = [['bank_name', 'Tên ngân hàng 1'], ['bank_bin', 'Mã BIN'], ['bank_account', 'Số tài khoản'], ['bank_holder', 'Chủ tài khoản'],
  ['bank2_name', 'Tên ngân hàng 2'], ['bank2_bin', 'Mã BIN (NH 2)'], ['bank2_account', 'Số tài khoản (NH 2)'], ['bank2_holder', 'Chủ tài khoản (NH 2)']];
const CASH_FIELDS: [keyof Settings, string][] = [['opening_cash', 'Tiền két đầu ca (₫)'], ['reserve_fund', 'Quỹ dự phòng (₫)']];
const LATE_FIELDS: [keyof Settings, string][] = [['late_step_minutes', 'Đi trễ từ (phút)'], ['late_step_amount', 'Phạt mỗi lần trễ / quên chấm (₫)']];
const PAY_FIELDS: [keyof Settings, string][] = [['pay_rate_day', '05–19h (₫/giờ)'], ['pay_rate_eve', '19–23h (₫/giờ)'], ['pay_rate_night', '23–05h (₫/giờ)'],
  ['allowance_day', 'Phụ cấp / ngày (₫)'], ['allowance_min_hours', 'Ca tối thiểu để có phụ cấp (giờ)'], ['full_base', 'Lương cơ bản full-time (₫)'],
  ['full_days', 'Số công chuẩn full-time'], ['full_allowance_days', 'Phụ cấp full-time tính theo (công)'], ['ot_multiplier', 'Hệ số OT (×)']];

export default function SettingsPage() {
  const {user, settings, logout} = useApp();
  const canEdit = isOwner(user.role); // store info and bank account are owner-only
  const [values, setValues] = useState(settings);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({old_password: '', new_password: '', confirm: ''});
  useEffect(() => setValues(settings), [settings]);

  const save = useAction('settings_save', {success: 'Đã lưu cài đặt'});
  const changePw = useAction('password_change', {success: 'Đã đổi mật khẩu', after: () => { setPwOpen(false); setPw({old_password: '', new_password: '', confirm: ''}); }});

  const fields = (list: [keyof Settings, string][]) => list.map(([key, label]) =>
    <Field key={key} label={label}><input value={values[key]} disabled={!canEdit} onChange={e => setValues({...values, [key]: e.target.value})}/></Field>);

  return <>
    <PageTitle label="WORKSPACE SETTINGS" title={<>Cấu hình <em>không gian làm việc.</em></>} desc="Thông tin quán, tài khoản ngân hàng và bảo mật."
      action={canEdit && <Btn onClick={() => save.mutate(values)} disabled={save.isPending}>Lưu thay đổi</Btn>}/>
    <div className="two-cols">
      <div>
        <Group title="Tài khoản">
          <Row title={user.full_name} sub={`${ROLE_LABEL[user.role]} · @${user.username}`}/>
          <Row title="Đổi mật khẩu" onClick={() => setPwOpen(true)}/>
        </Group>
        <Group title="App điện thoại" footer="Nhập địa chỉ này trong app Flutter (thay localhost bằng IP máy chạy XAMPP trong mạng LAN).">
          <Row title="Địa chỉ API" detail={new URL(API_ROOT, location.href).href}/>
        </Group>
        <Group><Row danger title="Đăng xuất" onClick={logout}/></Group>
      </div>
      <div>
        <Group title="Thông tin quán" footer={canEdit ? 'In trên hóa đơn.' : 'Chỉ chủ quán được sửa.'}>{fields(STORE_FIELDS)}</Group>
        {canEdit && <Group title="Ngân hàng · VietQR" footer="Mã BIN 6 số, VD: Vietcombank 970436, Techcombank 970407, MB 970422.">{fields(BANK_FIELDS)}</Group>}
        {canEdit && <Group title="Báo cáo ca" footer="Dùng để tính tiền két và refill dự phòng khi chốt ca.">{fields(CASH_FIELDS)}</Group>}
      {canEdit && <Group title="Lương" footer="Part-time tính theo giờ trong ca đã xếp, mỗi khung giờ một mức. Full-time: lương cơ bản × công ÷ số công chuẩn (mỗi tháng off 4 ngày). OT phải được leader duyệt.">{fields(PAY_FIELDS)}</Group>}
        {canEdit && <Group title="Phạt đi trễ" footer="So với giờ bắt đầu ca trong Lịch làm. VD mỗi 10 phút trừ 50.000 ₫: trễ 10–19 phút trừ 50.000, 20–29 phút trừ 100.000.">{fields(LATE_FIELDS)}</Group>}
        {isLead(user.role) && <Tables/>}
      </div>
    </div>

    <Sheet open={pwOpen} title="Đổi mật khẩu" onClose={() => setPwOpen(false)}
      action={<SheetAction disabled={!pw.old_password || pw.new_password.length < 10 || pw.new_password !== pw.confirm}
        onClick={() => changePw.mutate({old_password: pw.old_password, new_password: pw.new_password})}>Lưu</SheetAction>}>
      <Group footer="Mật khẩu mới cần ít nhất 10 ký tự.">
        <Field label="Hiện tại"><input type="password" value={pw.old_password} onChange={e => setPw({...pw, old_password: e.target.value})}/></Field>
        <Field label="Mới"><input type="password" value={pw.new_password} onChange={e => setPw({...pw, new_password: e.target.value})}/></Field>
        <Field label="Nhập lại"><input type="password" value={pw.confirm} onChange={e => setPw({...pw, confirm: e.target.value})}/></Field>
      </Group>
    </Sheet>
  </>;
}

/** Tables used when taking dine-in orders (leader / owner). */
function Tables() {
  const ask = useAsk();
  const q = useData<{items: CafeTable[]}>('tables');
  const [form, setForm] = useState({name: '', area: 'Trong nhà', seats: 4});
  const save = useAction('table_save', {success: 'Đã thêm bàn', after: () => setForm({...form, name: ''})});
  const remove = useAction<{id: number}>('table_delete', {success: 'Đã xóa bàn'});
  return (
    <Panel title="Bàn trong quán" subtitle="Thu ngân chọn bàn khi khách ngồi tại quán">
      <Group>
        {q.data?.items.map(t =>
          <Row key={t.id} title={t.name} sub={`${t.area} · ${t.seats} ghế`} right={<>
            {!Number(t.is_active) && <Status>Tạm ẩn</Status>}
            <button className="icon-btn" aria-label="Xóa bàn" onClick={async () => { if (await ask({title: `Xóa bàn ${t.name}?`, ok: 'Xóa', danger: true})) remove.mutate({id: t.id}); }}><Trash2 size={16}/></button>
          </>}/>)}
      </Group>
      <form className="inline-form" onSubmit={e => { e.preventDefault(); save.mutate(form); }}>
        <input required maxLength={30} value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="Tên bàn, VD: B7"/>
        <input maxLength={60} value={form.area} onChange={e => setForm({...form, area: e.target.value})} placeholder="Khu vực"/>
        <input type="number" min={1} max={30} value={form.seats} onChange={e => setForm({...form, seats: Number(e.target.value)})} style={{width: 80}}/>
        <Btn type="submit">Thêm bàn</Btn>
      </form>
    </Panel>
  );
}