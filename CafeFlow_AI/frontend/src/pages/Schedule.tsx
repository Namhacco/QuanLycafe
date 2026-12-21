import {useState} from 'react';
import {Check, ChevronLeft, ChevronRight, Copy, X} from 'lucide-react';
import {isLead, isoDay, ROLE_LABEL, type Plan, type ShiftRequest, type Week} from '../api';
import {useApp} from '../App';
import {Async, Btn, Empty, Field, Group, PageTitle, Panel, Row, Segmented, Sheet, SheetAction, Status, cls, useAction, useAsk, useData, useToast} from '../ui';

export const SHIFT_TEMPLATES: [string, string, string][] = [['Ca sáng', '07:00', '12:00'], ['Ca chiều', '12:00', '17:00'], ['Ca tối', '17:00', '22:30'], ['Cả ngày', '07:00', '17:00']];
const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return isoDay(x); };
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const REQ_LABEL = {off: 'Xin off', swap: 'Đổi ca'};
const REQ_STATUS: Record<ShiftRequest['status'], [string, 'ok' | 'bad' | 'warning' | 'neutral']> =
  {pending: ['Chờ duyệt', 'warning'], approved: ['Đã duyệt', 'ok'], rejected: ['Từ chối', 'bad'], cancelled: ['Đã hủy', 'neutral']};

type Edit = {id: number; user_id: number; name: string; day: string; start_time: string; end_time: string; note: string};
type Ask = {plan: Plan; type: 'off' | 'swap'; to_user_id: string; reason: string};

/** Weekly board everyone can see. Leader plans; staff ask for a day off or a swap on their own upcoming shifts. */
export default function Schedule() {
  const {user} = useApp();
  const lead = isLead(user.role);
  const [week, setWeek] = useState(isoDay(new Date()));
  const [edit, setEdit] = useState<Edit | null>(null);
  const [req, setReq] = useState<Ask | null>(null);
  const confirm = useAsk();
  const toast = useToast();
  const q = useData<Week>('schedule', {week}, true, 60000);
  const rq = useData<{items: ShiftRequest[]}>('requests', undefined, true, 60000);
  const save = useAction('schedule_save', {success: 'Đã lưu ca', after: () => setEdit(null)});
  const remove = useAction('schedule_delete', {success: 'Đã xóa ca', after: () => setEdit(null)});
  const copy = useAction<{week: string}, {copied: number}>('schedule_copy', {after: r => toast(`Đã chép ${r.copied} ca từ tuần trước`)});
  const ask = useAction('request_create', {success: 'Đã gửi đơn, chờ Leader duyệt', after: () => setReq(null)});
  const cancel = useAction('request_cancel', {success: 'Đã hủy đơn'});
  const decide = useAction('request_decide', {success: 'Đã cập nhật lịch'});

  const w = q.data;
  const days = w ? [0, 1, 2, 3, 4, 5, 6].map(i => addDays(w.from, i)) : [];
  const today = isoDay(new Date());
  const at = (uid: number, d: string) => w?.items.find(p => p.user_id === uid && p.day === d);
  // Leader sees everyone; others see the whole team too (the board is shared), own row first.
  const people = (w?.people || []).slice().sort((a, b) => Number(b.id === user.id) - Number(a.id === user.id));
  const requests = rq.data?.items || [];
  const pending = requests.filter(r => r.status === 'pending');

  const open = (uid: number, name: string, d: string) => {
    const p = at(uid, d);
    if (lead) return setEdit({id: p?.id || 0, user_id: uid, name, day: d, start_time: p?.start_time || '07:00', end_time: p?.end_time || '12:00', note: p?.note || ''});
    if (p && uid === user.id && p.status === 'work' && d >= today && !p.pending) setReq({plan: p, type: 'off', to_user_id: '', reason: ''});
  };

  return <>
    <PageTitle label="WEEKLY SCHEDULE" title={<>Lịch làm <em>theo tuần.</em></>}
      desc={lead ? 'Chạm ô để xếp hoặc sửa ca. Lịch hiển thị cho mọi người; đơn đổi ca / xin off cần bạn duyệt.' : 'Lịch chung của cả quán. Chạm ca sắp tới của bạn để xin off hoặc đổi ca (Leader duyệt).'}
      action={<>
        <Btn variant="outline" onClick={() => setWeek(addDays(w?.from || week, -7))}><ChevronLeft size={17}/></Btn>
        <Btn variant="outline" onClick={() => setWeek(isoDay(new Date()))}>Tuần này</Btn>
        <Btn variant="outline" onClick={() => setWeek(addDays(w?.from || week, 7))}><ChevronRight size={17}/></Btn>
        {lead && <Btn onClick={() => w && copy.mutate({week: w.from})} disabled={copy.isPending}><Copy size={16}/> Chép tuần trước</Btn>}
      </>}/>

    <Async q={q}>
      <Panel title={w ? `Tuần ${dm(w.from)} – ${dm(w.to)}` : ''}>
        {people.length ? <div className="table-scroll"><table className="schedule">
          <thead><tr><th>Nhân viên</th>{days.map((d, i) => <th key={d} className={cls(d === today && 'is-today')}>{WD[i]} <small>{dm(d)}</small></th>)}</tr></thead>
          <tbody>{people.map(p => <tr key={p.id} className={cls(p.id === user.id && 'is-me')}>
            <td className="cell-strong">{p.full_name}<div className="row-sub">{ROLE_LABEL[p.role]}</div></td>
            {days.map(d => {
              const s = at(p.id, d);
              const clickable = lead || (s && p.id === user.id && s.status === 'work' && d >= today && !s.pending);
              return <td key={d} className={cls('slot', clickable && 'click', d === today && 'is-today')} onClick={() => open(p.id, p.full_name, d)}>
                {s ? <span className={cls('shift-chip', s.status === 'off' && 'off')} title={s.note || ''}>
                  {s.status === 'off' ? 'OFF' : `${s.start_time}–${s.end_time}`}{s.pending && <i className="dot" title="Có đơn chờ duyệt"/>}
                </span> : lead ? <span className="slot-add">+</span> : null}
              </td>;
            })}
          </tr>)}</tbody>
        </table></div> : <Empty text="Chưa có nhân viên"/>}
      </Panel>
    </Async>

    <Panel title={lead ? `Đơn đổi ca / xin off${pending.length ? ` · ${pending.length} chờ duyệt` : ''}` : 'Đơn của tôi'}>
      {requests.length ? <div className="table-scroll"><table>
        <thead><tr><th>Ngày</th><th>Ca</th>{lead && <th>Nhân viên</th>}<th>Loại</th><th>Lý do</th><th>Trạng thái</th><th></th></tr></thead>
        <tbody>{requests.map(r => <tr key={r.id}>
          <td>{dm(r.day)}</td><td>{r.start_time}–{r.end_time}</td>{lead && <td className="cell-strong">{r.full_name}</td>}
          <td>{REQ_LABEL[r.type]}{r.to_name && <> → <strong>{r.to_name}</strong></>}</td><td>{r.reason}</td>
          <td><Status kind={REQ_STATUS[r.status][1]}>{REQ_STATUS[r.status][0]}</Status>{r.decided_name && <div className="row-sub">{r.decided_name}</div>}</td>
          <td className="actions">{r.status === 'pending' && (lead
            ? <><Btn onClick={() => decide.mutate({id: r.id, approve: true})}><Check size={15}/> Duyệt</Btn>
                <Btn variant="outline" onClick={() => decide.mutate({id: r.id, approve: false})}><X size={15}/> Từ chối</Btn></>
            : r.user_id === user.id && <Btn variant="outline" onClick={() => cancel.mutate({id: r.id})}>Hủy đơn</Btn>)}</td>
        </tr>)}</tbody>
      </table></div> : <Empty text="Chưa có đơn nào"/>}
    </Panel>

    <Sheet open={!!edit} title={edit ? `${edit.name} · ${dm(edit.day)}` : ''} onClose={() => setEdit(null)}
      action={<SheetAction disabled={save.isPending} onClick={() => edit && save.mutate(edit)}>Lưu</SheetAction>}>
      {edit && <>
        <div className="pill-row">{SHIFT_TEMPLATES.map(([n, a, b]) =>
          <button key={n} type="button" className={cls('pill', edit.start_time === a && edit.end_time === b && 'on')} onClick={() => setEdit({...edit, start_time: a, end_time: b})}>{n} {a}–{b}</button>)}</div>
        <Group footer="Vào ca trễ so với giờ bắt đầu sẽ bị trừ tiền theo mức phạt trong Cài đặt.">
          <Field label="Bắt đầu"><input type="time" value={edit.start_time} onChange={e => setEdit({...edit, start_time: e.target.value})}/></Field>
          <Field label="Kết thúc"><input type="time" value={edit.end_time} onChange={e => setEdit({...edit, end_time: e.target.value})}/></Field>
          <Field label="Ghi chú"><input value={edit.note} maxLength={200} onChange={e => setEdit({...edit, note: e.target.value})} placeholder="VD: đứng quầy bar"/></Field>
        </Group>
        {edit.id > 0 && <Group><Row danger title="Xóa ca này" onClick={async () => { if (await confirm({title: 'Xóa ca này khỏi lịch?', ok: 'Xóa', danger: true})) remove.mutate({id: edit.id}); }}/></Group>}
      </>}
    </Sheet>

    <Sheet open={!!req} title={req ? `Ca ${dm(req.plan.day)} · ${req.plan.start_time}–${req.plan.end_time}` : ''} onClose={() => setReq(null)}
      action={<SheetAction disabled={!req?.reason.trim() || (req?.type === 'swap' && !req.to_user_id) || ask.isPending}
        onClick={() => req && ask.mutate({schedule_id: req.plan.id, type: req.type, to_user_id: req.type === 'swap' ? req.to_user_id : null, reason: req.reason})}>Gửi</SheetAction>}>
      {req && <>
        <Segmented value={req.type} options={[['off', 'Xin off'], ['swap', 'Nhờ người làm thay']]} onChange={v => setReq({...req, type: v})}/>
        <Group footer="Đơn chỉ có hiệu lực khi Leader duyệt. Lịch sẽ tự cập nhật cho mọi người.">
          {req.type === 'swap' && <Field label="Người làm thay">
            <select value={req.to_user_id} onChange={e => setReq({...req, to_user_id: e.target.value})}>
              <option value="">Chọn người</option>
              {(w?.people || []).filter(p => p.id !== user.id && !at(p.id, req.plan.day)).map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select></Field>}
          <Field label="Lý do"><input value={req.reason} maxLength={300} onChange={e => setReq({...req, reason: e.target.value})} placeholder="VD: ốm, việc gia đình…"/></Field>
        </Group>
      </>}
    </Sheet>
  </>;
}
