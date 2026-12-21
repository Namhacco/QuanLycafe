import {useEffect, useState} from 'react';
import QRCode from 'qrcode';
import {Camera, Clock, Plus, QrCode, ScanFace} from 'lucide-react';
import {api, isLead, isOwner, money, number, ROLE_LABEL, thisMonth, timeOf, type OnShift, type Shift, type User} from '../api';
import {useApp} from '../App';
import {Async, Btn, Empty, Field, Group, PageTitle, Panel, Row, Segmented, Sheet, SheetAction, Status, Switch, useAction, useAsk, useData} from '../ui';

/** "2 giờ 15 phút" since a datetime. */
const since = (from: string) => {
  const min = Math.max(0, Math.round((Date.now() - new Date(from.replace(' ', 'T')).getTime()) / 60000));
  return `${Math.floor(min / 60)} giờ ${min % 60} phút`;
};

/** Personal check-in QR: a new code every minute, so a screenshot cannot be reused. */
function MyQr() {
  const [img, setImg] = useState('');
  const [left, setLeft] = useState(0);
  useEffect(() => {
    let alive = true, timer = 0;
    const load = async () => {
      const r = await api<{token: string; expires_in: number}>('my_qr');
      if (!alive) return;
      setImg(await QRCode.toDataURL(r.token, {width: 260, margin: 1}));
      let s = r.expires_in - 5; setLeft(s);
      clearInterval(timer);
      timer = window.setInterval(() => { s--; setLeft(s); if (s <= 0) void load(); }, 1000);
    };
    void load();
    return () => { alive = false; clearInterval(timer); };
  }, []);
  return <div className="my-qr">{img ? <img src={img} alt="Mã QR chấm công"/> : <div className="spinner"/>}<p className="muted">Đưa mã vào camera kiosk ở quầy · đổi mã sau {left}s</p></div>;
}

/** Shift status + personal QR, also shown on the dashboard. */
export function ShiftCard({open}: {open: {check_in: string} | null}) {
  const [qr, setQr] = useState(false);
  return (
    <Panel title="Ca làm của bạn" right={<Status kind={open ? 'ok' : 'neutral'}>{open ? 'Đang trong ca' : 'Chưa vào ca'}</Status>}>
      <div className="shift-card">
        <Clock size={30}/>
        <div>
          <strong>{open ? `Vào ca lúc ${timeOf(open.check_in)}` : 'Chấm công bằng mã QR + khuôn mặt'}</strong>
          <p className="muted">{open ? `Đã làm ${since(open.check_in)}. Quét lại mã ở kiosk để kết thúc ca.` : 'Mở mã QR, đưa vào camera kiosk ở quầy rồi nhìn thẳng vào camera.'}</p>
        </div>
        <Btn onClick={() => setQr(true)}><QrCode size={16}/> {open ? 'Mã kết thúc ca' : 'Mã vào ca'}</Btn>
      </div>
      <Sheet open={qr} title="Mã chấm công" onClose={() => setQr(false)}>{qr && <MyQr/>}</Sheet>
    </Panel>
  );
}

/** Owner: photos taken by the kiosk, to check who really came. */
function Photos({id, onClose}: {id: number; onClose: () => void}) {
  const q = useData<{in_photo: string | null; out_photo: string | null; face_photo: string | null}>('shift_photos', {id}, !!id);
  return <Sheet open={!!id} title="Ảnh chấm công" onClose={onClose}>
    <div className="photo-row">
      {([['face_photo', 'Ảnh đã đăng ký'], ['in_photo', 'Lúc vào ca'], ['out_photo', 'Lúc kết thúc ca']] as const).map(([k, label]) =>
        <figure key={k}>{q.data?.[k] ? <img src={q.data[k]!} alt={label}/> : <div className="photo-empty">Không có ảnh</div>}<figcaption>{label}</figcaption></figure>)}
    </div>
  </Sheet>;
}

/** Who is working right now (leader / owner). */
export function OnShiftPanel({people}: {people: OnShift[]}) {
  return (
    <Panel title="Đang trong ca" subtitle={`${people.length} người`}>
      {people.length ? <Group>
        {people.map(p => <Row key={p.id} title={p.full_name} sub={ROLE_LABEL[p.role]} detail={`từ ${timeOf(p.check_in)} · ${since(p.check_in)}`}/>)}
      </Group> : <Empty text="Chưa ai vào ca"/>}
    </Panel>
  );
}

type Form = {id: number; user_id: number; check_in: string; check_out: string; note: string; missed: boolean; excused: boolean; fine: number};

export default function Attendance() {
  const {user, settings} = useApp();
  const ask = useAsk();
  const lead = isLead(user.role);
  const owner = isLead(user.role); // owner + leader add, fix, delete shifts
  const [month, setMonth] = useState(thisMonth());
  const [scope, setScope] = useState<'mine' | 'all'>(lead ? 'all' : 'mine');
  const [form, setForm] = useState<Form | null>(null);
  const [photos, setPhotos] = useState(0);

  const q = useData<{open: Shift | null; items: Shift[]; on_shift: OnShift[]}>('attendance', {month, all: scope === 'all' ? 1 : undefined});
  const team = useData<{items: User[]}>('team', undefined, owner);
  const save = useAction('attendance_save', {success: 'Đã lưu ca làm', after: () => setForm(null)});
  const remove = useAction<{id: number}>('attendance_delete', {success: 'Đã xóa ca', after: () => setForm(null)});
  const waive = useAction<{id: number}>('penalty_waive', {success: 'Đã bỏ phạt ca này'});

  const items = q.data?.items || [];
  const total = items.reduce((s, x) => s + Number(x.hours), 0);
  const input = (s: string | null) => (s || '').slice(0, 16).replace(' ', 'T');
  const edit = (x?: Shift) => setForm({id: x?.id || 0, user_id: x?.user_id || 0, check_in: input(x?.check_in || null), check_out: input(x?.check_out || null), note: x?.note || '', missed: !!Number(x?.missed), excused: false, fine: Number(x?.fine || 0)});

  return <>
    <PageTitle label="TIME & ATTENDANCE" title={<>Chấm công <em>rõ ràng.</em></>}
      desc={owner ? 'Leader và chủ quán thêm, sửa, xóa ca; đánh dấu quên chấm hoặc nhập phạt khác ngay trong ca.' : 'Giờ công dùng để tính lương cuối tháng.'}
      action={owner && <Btn onClick={() => edit()}><Plus size={17}/> Thêm ca</Btn>}/>

    <Async q={q}>
      <div className="two-cols">
        <ShiftCard open={q.data?.open || null}/>
        {lead && <OnShiftPanel people={q.data?.on_shift || []}/>}
      </div>

      <Panel title={`Ca làm tháng ${month.slice(5)}/${month.slice(0, 4)}`} subtitle={`${items.length} ca · ${number(total)} giờ`}
        right={<input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)}/>}>
        {lead && <div className="toolbar"><Segmented value={scope} onChange={setScope} options={[['all', 'Cả quán'], ['mine', 'Của tôi']]}/></div>}
        {items.length ? <div className="table-scroll"><table>
          <thead><tr>{scope === 'all' && <th>Nhân viên</th>}<th>Ngày</th><th>Giờ vào</th><th>Giờ ra</th><th>Số giờ</th><th>Đi trễ · Phạt</th><th>Xác thực</th><th>Ghi chú</th>{owner && <th></th>}</tr></thead>
          <tbody>{items.map(x =>
            <tr key={x.id}>
              {scope === 'all' && <td className="cell-strong">{x.full_name}</td>}
              <td>{x.check_in.slice(0, 10)}</td>
              <td>{timeOf(x.check_in)}</td>
              <td>{x.check_out ? timeOf(x.check_out) : <Status kind="ok">Đang làm</Status>}</td>
              <td className="cell-strong">{number(x.hours)}</td>
              <td>{Number(x.late_minutes) > 0 || Number(x.missed) || Number(x.fine) ? <><span className="text-bad">{[Number(x.late_minutes) > 0 && `trễ ${x.late_minutes}p`, Number(x.missed) && 'quên chấm', Number(x.fine) > 0 && `phạt khác ${money(x.fine)}`].filter(Boolean).join(' · ')}</span>
                {owner && Number(x.late_penalty) > 0 && <Btn variant="ghost" onClick={() => waive.mutate({id: x.id})}>Bỏ phạt</Btn>}</> : '—'}</td>
              <td>{Number(x.has_photo) ? <Status kind="ok"><ScanFace size={13}/> QR + mặt</Status> : <Status>Thủ công</Status>}</td>
              <td>{x.note || '—'}</td>
              {owner && <td><div className="table-actions">{Number(x.has_photo) > 0 && <Btn variant="ghost" onClick={() => setPhotos(x.id)}><Camera size={15}/></Btn>}<Btn variant="ghost" onClick={() => edit(x)}>Sửa</Btn></div></td>}
            </tr>)}
          </tbody>
        </table></div> : <Empty text="Chưa có ca làm trong tháng này"/>}
      </Panel>
    </Async>

    <Photos id={photos} onClose={() => setPhotos(0)}/>
    <Sheet open={!!form} title={form?.id ? 'Sửa ca làm' : 'Thêm ca làm'} onClose={() => setForm(null)}
      action={<SheetAction disabled={!form?.user_id || !form.check_in || save.isPending} onClick={() => save.mutate(form)}>Lưu</SheetAction>}>
      {form && <>
        <Group footer="Để trống giờ ra nếu nhân viên vẫn đang làm. Một ca tối đa 16 giờ.">
          <Field label="Nhân viên">
            <select value={form.user_id} onChange={e => setForm({...form, user_id: Number(e.target.value)})}>
              <option value={0}>Chọn…</option>
              {team.data?.items.map(u => <option key={u.id} value={u.id}>{u.full_name} ({ROLE_LABEL[u.role]})</option>)}
            </select>
          </Field>
          <Field label="Giờ vào"><input type="datetime-local" value={form.check_in} onChange={e => setForm({...form, check_in: e.target.value})}/></Field>
          <Field label="Giờ ra"><input type="datetime-local" value={form.check_out} onChange={e => setForm({...form, check_out: e.target.value})}/></Field>
          <Field label="Ghi chú"><input value={form.note} maxLength={300} onChange={e => setForm({...form, note: e.target.value})} placeholder="VD: bùm ca, mất điện…"/></Field>
        </Group>
        <Group title="Phạt" footer={`Đi trễ từ ${settings.late_step_minutes} phút hoặc quên chấm vào / ra: phạt ${money(settings.late_step_amount)} mỗi lần. Phạt khác (bùm ca, vệ sinh…) do leader nhập, ghi lý do ở ghi chú.`}>
          <Row title="Quên chấm vào / ra" right={<Switch on={form.missed} onChange={missed => setForm({...form, missed})}/>}/>
          <Row title="Cho phép đi trễ (không phạt)" right={<Switch on={form.excused} onChange={excused => setForm({...form, excused})}/>}/>
          <Field label="Phạt khác (₫)"><input type="number" min={0} step={50000} value={form.fine || ''} onChange={e => setForm({...form, fine: Number(e.target.value)})} placeholder="0"/></Field>
        </Group>
        {form.id > 0 && <Group><Row danger title="Xóa ca này" onClick={async () => { if (await ask({title: 'Xóa ca làm này?', ok: 'Xóa', danger: true})) remove.mutate({id: form.id}); }}/></Group>}
      </>}
    </Sheet>
  </>;
}
