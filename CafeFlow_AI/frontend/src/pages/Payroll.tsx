import {useState} from 'react';
import {AlarmClock, Clock, Download, Gift, Plus, Timer, Users, Wallet} from 'lucide-react';
import {API_ROOT, isLead, money, number, ROLE_LABEL, thisMonth, type Overtime, type PayRow, type PayRules} from '../api';
import {useApp} from '../App';
import {Async, Btn, Empty, Field, Group, PageTitle, Panel, Row, Segmented, Sheet, SheetAction, Stat, Status, useAction, useData} from '../ui';

const hm = (s: string) => s.slice(11, 16);
const dm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const k = (v: number) => `${Math.round(Number(v) / 1000)}k`;

/** The pay rules in one line, from Cài đặt. */
const rulesText = (R?: PayRules) => R ? `Part-time: 05–19h ${k(R.pay_rate_day)}/h · 19–23h ${k(R.pay_rate_eve)}/h · 23–05h ${k(R.pay_rate_night)}/h. `
  + `Full-time: ${money(R.full_base)} / ${R.full_days} công. Phụ cấp ${k(R.allowance_day)}/ngày khi ca ≥ ${R.allowance_min_hours} giờ (full-time tính ${R.full_allowance_days} công). `
  + `OT ×${R.ot_multiplier}, phải được leader duyệt.` : '';

/** Every part of one person's pay. */
function Breakdown({r, R}: {r: PayRow; R?: PayRules}) {
  const full = r.pay_type === 'full';
  return <Group footer="Giờ tính lương chỉ trong giờ ca đã xếp; đến sớm / về trễ chỉ được tính khi có OT được duyệt. Ca đang làm tính đến hiện tại.">
    <Row title="Hình thức" detail={full ? `Full-time · ${money(r.base_salary)} / ${R?.full_days ?? 26} công` : 'Part-time · theo giờ'}/>
    <Row title="Ngày làm · Công" detail={`${r.days} ngày · ${number(r.cong)} công`}/>
    <Row title={`Giờ 05–19h${R && !full ? ` × ${k(R.pay_rate_day)}` : ''}`} detail={`${number(r.hours_day)} giờ`}/>
    <Row title={`Giờ 19–23h${R && !full ? ` × ${k(R.pay_rate_eve)}` : ''}`} detail={`${number(r.hours_eve)} giờ`}/>
    <Row title={`Giờ 23–05h${R && !full ? ` × ${k(R.pay_rate_night)}` : ''}`} detail={`${number(r.hours_night)} giờ`}/>
    <Row title={full ? 'Lương cơ bản theo công' : 'Lương theo giờ'} detail={money(r.salary)}/>
    <Row title="Phụ cấp" detail={`+${money(r.allowance)}`}/>
    <Row title={`Tăng ca OT (${number(r.ot_hours)} giờ × ${R?.ot_multiplier ?? 2})`} detail={`+${money(r.ot_pay)}`}/>
    <Row title="Thưởng" detail={`+${money(r.bonus)}`}/>
    <Row title="Phụ cấp thêm" detail={`+${money(r.extra_allowance)}`}/>
    <Row title="Khấu trừ" detail={`−${money(r.deduction)}`}/>
    <Row title={`Phạt đi trễ (${r.late_count} lần · ${r.late_minutes} phút)`} detail={<span className={Number(r.penalty) ? 'text-bad' : ''}>−{money(r.penalty)}</span>}/>
    {r.note && <Row title="Ghi chú" detail={r.note}/>}
    <Row title={<strong>Thực lĩnh</strong>} detail={<strong>{money(r.net)}</strong>}/>
  </Group>;
}

/** Each shift: planned, actual, paid window, hours per band. */
function Shifts({userId, month}: {userId: number; month: string}) {
  const q = useData<{row: PayRow}>('payslip', {month, user_id: userId}, true, 30000);
  const r = q.data?.row;
  return <Panel title="Từng ca trong tháng">
    <Async q={q}>{r?.shifts?.length ? <div className="table-scroll"><table>
      <thead><tr><th>Ngày</th><th>Ca xếp</th><th>Vào – Ra</th><th>Tính lương</th><th>05–19h</th><th>19–23h</th><th>23–05h</th><th>Giờ</th>{r.pay_type === 'part' && <th>Tiền</th>}<th>Đi trễ</th></tr></thead>
      <tbody>{[...r.shifts].reverse().map(s => <tr key={s.id}>
        <td>{dm(s.day)}</td><td>{s.plan || '—'}</td><td>{hm(s.check_in)} – {s.check_out ? hm(s.check_out) : <Status kind="ok">đang làm</Status>}</td><td>{s.paid || '—'}</td>
        <td>{number(s.day_h)}</td><td>{number(s.eve_h)}</td><td>{number(s.night_h)}</td><td className="cell-strong">{number(s.hours)}</td>{r.pay_type === 'part' && <td>{money(s.pay)}</td>}
        <td>{s.late_minutes > 0 ? <span className="text-bad">{s.late_minutes}p · −{money(s.late_penalty)}</span> : '—'}</td>
      </tr>)}</tbody>
    </table></div> : <Empty text="Chưa có ca nào trong tháng"/>}</Async>
  </Panel>;
}

/** Overtime: staff ask, a leader approves; a leader's own entry is approved at once. */
function OvertimePanel({month, lead, people}: {month: string; lead: boolean; people: PayRow[]}) {
  const q = useData<{items: Overtime[]}>('overtime', {month}, true, 30000);
  const [form, setForm] = useState<{user_id: number; start_at: string; minutes: number; reason: string} | null>(null);
  const create = useAction('overtime_create', {success: lead ? 'Đã thêm OT' : 'Đã gửi đơn OT, chờ leader duyệt', after: () => setForm(null)});
  const decide = useAction<{id: number; approve: boolean}>('overtime_decide', {success: 'Đã xử lý đơn OT'});
  const cancel = useAction<{id: number}>('overtime_cancel', {success: 'Đã hủy đơn OT'});
  const items = q.data?.items || [];
  const STATUS = {pending: ['warning', 'Chờ duyệt'], approved: ['ok', 'Đã duyệt'], rejected: ['bad', 'Từ chối'], cancelled: ['neutral', 'Đã hủy']} as const;
  return <Panel title={`Tăng ca (OT) · ${items.filter(o => o.status === 'pending').length} chờ duyệt`} subtitle="OT được tính ×2 theo lương giờ của khung giờ, chỉ khi leader duyệt."
    right={<Btn variant="outline" onClick={() => setForm({user_id: people[0]?.user_id || 0, start_at: `${new Date().toISOString().slice(0, 10)}T23:00`, minutes: 60, reason: ''})}><Plus size={16}/> {lead ? 'Thêm OT' : 'Xin OT'}</Btn>}>
    <Async q={q}>{items.length ? <div className="table-scroll"><table>
      <thead><tr>{lead && <th>Nhân viên</th>}<th>Bắt đầu</th><th>Thời gian</th><th>Lý do</th><th>Trạng thái</th><th></th></tr></thead>
      <tbody>{items.map(o => <tr key={o.id}>
        {lead && <td className="cell-strong">{o.full_name}</td>}<td>{dm(o.start_at)} {hm(o.start_at)}</td><td>{number(o.minutes / 60)} giờ</td><td>{o.reason}</td>
        <td><Status kind={STATUS[o.status][0]}>{STATUS[o.status][1]}</Status>{o.decided_name && <span className="row-sub"> · {o.decided_name}</span>}</td>
        <td>{o.status === 'pending' && <div className="table-actions">
          {lead ? <><Btn variant="outline" onClick={() => decide.mutate({id: o.id, approve: true})}>Duyệt</Btn><Btn variant="ghost" onClick={() => decide.mutate({id: o.id, approve: false})}>Từ chối</Btn></>
            : <Btn variant="ghost" onClick={() => cancel.mutate({id: o.id})}>Hủy</Btn>}
        </div>}</td>
      </tr>)}</tbody>
    </table></div> : <Empty text="Chưa có OT trong tháng"/>}</Async>
    <Sheet open={!!form} title={lead ? 'Thêm OT (duyệt luôn)' : 'Xin tăng ca'} onClose={() => setForm(null)}
      action={<SheetAction disabled={!form?.reason.trim() || create.isPending} onClick={() => form && create.mutate({...form, start_at: form.start_at.replace('T', ' ')})}>Gửi</SheetAction>}>
      {form && <Group footer="VD ca kết thúc 23:00, ở lại dọn quán đến 00:30 → bắt đầu 23:00, 90 phút.">
        {lead && <Field label="Nhân viên"><select value={form.user_id} onChange={e => setForm({...form, user_id: Number(e.target.value)})}>{people.map(p => <option key={p.user_id} value={p.user_id}>{p.full_name}</option>)}</select></Field>}
        <Field label="Bắt đầu"><input type="datetime-local" value={form.start_at} onChange={e => setForm({...form, start_at: e.target.value})}/></Field>
        <Field label="Số phút"><input type="number" min={15} max={480} step={15} value={form.minutes} onChange={e => setForm({...form, minutes: Number(e.target.value)})}/></Field>
        <Field label="Lý do"><input value={form.reason} maxLength={300} onChange={e => setForm({...form, reason: e.target.value})} placeholder="VD: khách đông, dọn quán"/></Field>
      </Group>}
    </Sheet>
  </Panel>;
}

type Edit = {r: PayRow; pay_type: 'part' | 'full'; base_salary: number; bonus: number; allowance: number; deduction: number; note: string};

export default function Payroll() {
  const {user} = useApp();
  const lead = isLead(user.role); // owner + leader see and adjust everyone's pay
  const [month, setMonth] = useState(thisMonth());
  const [edit, setEdit] = useState<Edit | null>(null);
  const q = useData<{items: PayRow[]; rules: PayRules}>('payroll', {month}, true, 30000); // real time
  const pay = useAction('team_pay', {success: 'Đã lưu hình thức lương'});
  const adjust = useAction('payroll_adjust', {success: 'Đã lưu bảng lương', after: () => setEdit(null)});
  const rows = q.data?.items || [], R = q.data?.rules;
  const picker = <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)}/>;
  const label = `${month.slice(5)}/${month.slice(0, 4)}`;

  if (!lead) {
    const r = rows[0];
    return <>
      <PageTitle label="MY PAYSLIP" title={<>Lương <em>của tôi.</em></>} desc={`Cập nhật mỗi 30 giây. ${rulesText(R)}`} action={picker}/>
      <Async q={q}>
        {r && <div className="stats-grid">
          <Stat label="Thực lĩnh tới hiện tại" value={money(r.net)} icon={Wallet}/>
          <Stat label="Công · Giờ" value={`${number(r.cong)} · ${number(r.hours)}h`} icon={Clock}/>
          <Stat label="Phụ cấp + OT" value={money(Number(r.allowance) + Number(r.ot_pay))} icon={Gift}/>
          <Stat label="Phạt đi trễ" value={money(r.penalty)} icon={AlarmClock}/>
        </div>}
        <div className="two-cols">
          <div>{r ? <Breakdown r={r} R={R}/> : <Empty text="Chưa có dữ liệu lương"/>}</div>
          {r && <Shifts userId={r.user_id} month={month}/>}
        </div>
        <OvertimePanel month={month} lead={false} people={rows}/>
      </Async>
    </>;
  }

  const sum = (key: keyof PayRow) => rows.reduce((s, r) => s + Number(r[key] || 0), 0);
  const save = () => {
    if (!edit) return;
    if (edit.pay_type !== edit.r.pay_type || (edit.pay_type === 'full' && edit.base_salary !== Number(edit.r.base_salary)))
      pay.mutate({id: edit.r.user_id, pay_type: edit.pay_type, base_salary: edit.base_salary});
    adjust.mutate({user_id: edit.r.user_id, month, bonus: edit.bonus, allowance: edit.allowance, deduction: edit.deduction, note: edit.note});
  };
  return <>
    <PageTitle label="PAYROLL" title={<>Bảng lương <em>tháng {label}.</em></>} desc={`Tính real time. Chạm một người để xem từng ca và chỉnh phụ cấp, thưởng, khấu trừ. ${rulesText(R)}`}
      action={<>{picker}<a className="btn btn-primary" href={`${API_ROOT}?action=payroll_export&month=${month}`}><Download size={17}/> Xuất Excel</a></>}/>
    <Async q={q}>
      <div className="stats-grid">
        <Stat label="Tổng thực lĩnh" value={money(sum('net'))} icon={Wallet} hint={`${rows.length} nhân viên`}/>
        <Stat label="Tổng giờ công" value={number(sum('hours'))} icon={Clock} hint={`${number(sum('cong'))} công`}/>
        <Stat label="Phụ cấp + thưởng" value={money(sum('allowance') + sum('extra_allowance') + sum('bonus'))} icon={Gift}/>
        <Stat label="OT · Phạt trễ" value={`${k(sum('ot_pay'))} · ${k(sum('penalty'))}`} icon={Timer} hint={`${number(sum('ot_hours'))} giờ OT`}/>
      </div>
      <Panel title={`Bảng lương tháng ${label}`}>
        {rows.length ? <div className="table-scroll"><table>
          <thead><tr><th>Nhân viên</th><th>Hình thức</th><th>Công</th><th>Giờ (ngày/tối/đêm)</th><th>Lương chính</th><th>Phụ cấp</th><th>OT</th><th>Thưởng</th><th>Khấu trừ</th><th>Phạt trễ</th><th>Thực lĩnh</th></tr></thead>
          <tbody>
            {rows.map(r =>
              <tr key={r.user_id} className="click-row" onClick={() => setEdit({r, pay_type: r.pay_type, base_salary: Number(r.base_salary) || Number(R?.full_base || 0),
                bonus: Number(r.bonus), allowance: Number(r.extra_allowance), deduction: Number(r.deduction), note: r.note})}>
                <td className="cell-strong">{r.full_name} {Number(r.working) > 0 && <Status kind="ok">trong ca</Status>}<div className="row-sub">{ROLE_LABEL[r.role]}</div></td>
                <td>{r.pay_type === 'full' ? <Status kind="neutral">Full-time</Status> : 'Part-time'}</td><td>{number(r.cong)}</td>
                <td>{number(r.hours)} <span className="row-sub">({number(r.hours_day)}/{number(r.hours_eve)}/{number(r.hours_night)})</span></td>
                <td>{money(r.salary)}</td><td>{money(Number(r.allowance) + Number(r.extra_allowance))}</td><td>{Number(r.ot_pay) ? money(r.ot_pay) : '—'}</td>
                <td>{Number(r.bonus) ? money(r.bonus) : '—'}</td><td>{Number(r.deduction) ? money(r.deduction) : '—'}</td>
                <td className={Number(r.penalty) ? 'text-bad' : ''}>{Number(r.penalty) ? `${money(r.penalty)} (${r.late_count})` : '—'}</td>
                <td className="cell-strong">{money(r.net)}</td>
              </tr>)}
            <tr><td className="cell-strong">Tổng cộng</td><td></td><td>{number(sum('cong'))}</td><td>{number(sum('hours'))}</td><td>{money(sum('salary'))}</td>
              <td>{money(sum('allowance') + sum('extra_allowance'))}</td><td>{money(sum('ot_pay'))}</td><td>{money(sum('bonus'))}</td><td>{money(sum('deduction'))}</td>
              <td>{money(sum('penalty'))}</td><td className="cell-strong">{money(sum('net'))}</td></tr>
          </tbody>
        </table></div> : <Empty text="Chưa có nhân viên"/>}
      </Panel>
      <OvertimePanel month={month} lead people={rows}/>
    </Async>

    <Sheet open={!!edit} title={edit?.r.full_name || ''} onClose={() => setEdit(null)}
      action={<SheetAction disabled={adjust.isPending || pay.isPending} onClick={save}>Lưu</SheetAction>}>
      {edit && <>
        <Group title="Hình thức lương" footer="Đổi hình thức áp dụng cho cả tháng đang xem và các tháng sau.">
          <div style={{padding: '10px 16px'}}><Segmented value={edit.pay_type} onChange={v => setEdit({...edit, pay_type: v})} options={[['part', 'Part-time (theo giờ)'], ['full', 'Full-time (theo tháng)']]}/></div>
          {edit.pay_type === 'full' && <Field label="Lương cơ bản / tháng"><input type="number" min={0} step={100000} value={edit.base_salary} onChange={e => setEdit({...edit, base_salary: Number(e.target.value)})}/></Field>}
        </Group>
        <Group title={`Điều chỉnh tháng ${label}`} footer={'Bỏ phạt một lần trễ: vào Chấm công, bấm "Bỏ phạt" ở ca đó.'}>
          <Field label="Thưởng (₫)"><input type="number" min={0} step={10000} value={edit.bonus || ''} onChange={e => setEdit({...edit, bonus: Number(e.target.value)})}/></Field>
          <Field label="Phụ cấp thêm (₫)"><input type="number" min={0} step={10000} value={edit.allowance || ''} onChange={e => setEdit({...edit, allowance: Number(e.target.value)})}/></Field>
          <Field label="Khấu trừ (₫)"><input type="number" min={0} step={10000} value={edit.deduction || ''} onChange={e => setEdit({...edit, deduction: Number(e.target.value)})}/></Field>
          <Field label="Ghi chú"><input value={edit.note} maxLength={300} onChange={e => setEdit({...edit, note: e.target.value})} placeholder="VD: thưởng chuyên cần, phụ cấp xăng"/></Field>
        </Group>
        <Breakdown r={edit.r} R={R}/>
        <Shifts userId={edit.r.user_id} month={month}/>
      </>}
    </Sheet>
  </>;
}
