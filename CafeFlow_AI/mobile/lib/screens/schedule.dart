// Weekly schedule board (everyone sees it), day-off / swap requests (leader approves).
import 'package:cupertino_ui/cupertino_ui.dart';

import '../api.dart';
import '../core.dart';

const shiftTemplates = [('Ca sáng', '07:00', '12:00'), ('Ca chiều', '12:00', '17:00'), ('Ca tối', '17:00', '22:30'), ('Cả ngày', '07:00', '17:00')];
const _wd = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const _reqType = {'off': 'Xin off', 'swap': 'Đổi ca'};
const _reqStatus = {'pending': ('Chờ duyệt', C.orange), 'approved': ('Đã duyệt', C.green), 'rejected': ('Từ chối', C.red), 'cancelled': ('Đã hủy', C.muted)};
String _dm(Object? d) => '$d'.length >= 10 ? '${'$d'.substring(8, 10)}/${'$d'.substring(5, 7)}' : '$d';

class ScheduleScreen extends StatefulWidget {
  const ScheduleScreen({super.key});
  @override
  State<ScheduleScreen> createState() => _ScheduleScreenState();
}

class _ScheduleScreenState extends State<ScheduleScreen> {
  DateTime week = DateTime.now();

  @override
  Widget build(BuildContext context) {
    final app = AppState.I;
    final me = i(app.user?['id']);
    final today = isoDay(DateTime.now());
    return Screen(
      title: 'Lịch làm',
      eyebrow: 'Weekly schedule',
      desc: app.isLead ? 'Chạm + để xếp ca, chạm ca để sửa. Đơn đổi ca / off ở cuối trang.' : 'Lịch chung của quán. Chạm ca sắp tới của bạn để xin off hoặc nhờ người làm thay.',
      children: [
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          CupertinoButton(onPressed: () => setState(() => week = week.subtract(const Duration(days: 7))), child: const Icon(CupertinoIcons.chevron_left)),
          CupertinoButton(onPressed: () => setState(() => week = DateTime.now()), child: const Text('Tuần này')),
          CupertinoButton(onPressed: () => setState(() => week = week.add(const Duration(days: 7))), child: const Icon(CupertinoIcons.chevron_right)),
        ]),
        Loader(
          key: ValueKey(isoDay(week)),
          every: const Duration(minutes: 1),
          load: () => Api.I.get('schedule', {'week': isoDay(week)}),
          builder: (r) {
            final from = DateTime.parse('${r['from']}');
            final items = rows(r['items']);
            final people = rows(r['people']);
            return Column(children: [
              if (app.isLead)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Btn('Chép lịch tuần trước', outline: true, onPressed: () => run(context, () => Api.I.post('schedule_copy', {'week': r['from']}), 'Đã chép lịch tuần trước')),
                ),
              for (var k = 0; k < 7; k++)
                () {
                  final day = isoDay(from.add(Duration(days: k)));
                  final list = items.where((x) => x['day'] == day).toList();
                  return group(header: '${_wd[k]} ${_dm(day)}${day == today ? ' · Hôm nay' : ''}', [
                    if (list.isEmpty && !app.isLead) const CupertinoListTile(title: Text('Chưa xếp ca', style: TextStyle(color: C.muted))),
                    for (final x in list)
                      CupertinoListTile(
                        leading: Icon(i(x['user_id']) == me ? CupertinoIcons.person_fill : CupertinoIcons.person, color: i(x['user_id']) == me ? C.brown : C.muted),
                        title: Text('${x['full_name']}', style: TextStyle(fontWeight: i(x['user_id']) == me ? FontWeight.w800 : null)),
                        subtitle: Text('${roleLabel[x['role']]}${x['note'] == null || x['note'] == '' ? '' : ' · ${x['note']}'}'),
                        additionalInfo: x['status'] == 'off' ? const Tag('OFF', color: C.muted) : Text('${x['start_time']}–${x['end_time']}', style: const TextStyle(fontWeight: FontWeight.w700, color: C.text)),
                        trailing: x['pending'] != null ? const Tag('chờ duyệt', color: C.orange) : null,
                        onTap: app.isLead
                            ? () => sheet(context, '${x['full_name']} · ${_dm(day)}', (_) => _PlanForm(people, day, x))
                            : i(x['user_id']) == me && x['status'] == 'work' && x['pending'] == null && day.compareTo(today) >= 0
                                ? () => sheet(context, 'Ca ${_dm(day)} · ${x['start_time']}–${x['end_time']}', (_) => _AskForm(x, people.where((p) => i(p['id']) != me && !list.any((y) => y['user_id'] == p['id'])).toList()))
                                : null,
                      ),
                    if (app.isLead)
                      CupertinoListTile(
                        leading: const Icon(CupertinoIcons.add_circled, color: C.brown),
                        title: const Text('Xếp ca', style: TextStyle(color: C.brown)),
                        onTap: () => sheet(context, 'Xếp ca ${_dm(day)}', (_) => _PlanForm(people.where((p) => !list.any((y) => y['user_id'] == p['id'])).toList(), day, null)),
                      ),
                  ]);
                }(),
            ]);
          },
        ),
        const RequestList(),
      ],
    );
  }
}

/// Leader: add or edit one shift.
class _PlanForm extends StatefulWidget {
  const _PlanForm(this.people, this.day, this.plan);
  final List people;
  final String day;
  final Map? plan;
  @override
  State<_PlanForm> createState() => _PlanFormState();
}

class _PlanFormState extends State<_PlanForm> {
  late int user = i(widget.plan?['user_id'] ?? (widget.people.isEmpty ? 0 : widget.people.first['id']));
  late final start = TextEditingController(text: '${widget.plan?['start_time'] ?? '07:00'}');
  late final end = TextEditingController(text: '${widget.plan?['end_time'] ?? '12:00'}');
  late final note = TextEditingController(text: '${widget.plan?['note'] ?? ''}');

  @override
  Widget build(BuildContext context) {
    final id = i(widget.plan?['id']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (id == 0)
        group(header: 'Nhân viên', [
          for (final p in widget.people)
            CupertinoListTile(
              title: Text('${p['full_name']}'),
              subtitle: Text('${roleLabel[p['role']]}'),
              trailing: user == i(p['id']) ? const Icon(CupertinoIcons.checkmark_alt, color: C.brown) : null,
              onTap: () => setState(() => user = i(p['id'])),
            ),
        ]),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final (n, a, b) in shiftTemplates)
          CupertinoButton(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            minimumSize: const Size(0, 34),
            color: start.text == a && end.text == b ? C.brown : C.card,
            borderRadius: BorderRadius.circular(99),
            onPressed: () => setState(() {
              start.text = a;
              end.text = b;
            }),
            child: Text('$n $a–$b', style: TextStyle(fontSize: 13, color: start.text == a && end.text == b ? C.card : C.text)),
          ),
      ]),
      group(footer: 'Giờ dạng 24h, VD 07:00. Vào ca trễ sẽ bị trừ tiền theo mức phạt trong Cài đặt.', [
        field('Bắt đầu', start, hint: '07:00'),
        field('Kết thúc', end, hint: '12:00'),
        field('Ghi chú', note, hint: 'VD: đứng quầy bar'),
      ]),
      Btn('Lưu ca', onPressed: user == 0
          ? null
          : () async {
              final ok = await run(context, () => Api.I.post('schedule_save', {'id': id, 'user_id': user, 'day': widget.day, 'start_time': start.text.trim(), 'end_time': end.text.trim(), 'note': note.text.trim()}), 'Đã lưu ca');
              if (ok != null && context.mounted) Navigator.pop(context);
            }),
      if (id > 0) ...[
        const SizedBox(height: 10),
        Btn('Xóa ca', danger: true, outline: true, onPressed: () async {
          if (!await confirm(context, 'Xóa ca này khỏi lịch?', ok: 'Xóa', danger: true) || !context.mounted) return;
          final ok = await run(context, () => Api.I.post('schedule_delete', {'id': id}), 'Đã xóa ca');
          if (ok != null && context.mounted) Navigator.pop(context);
        }),
      ],
    ]);
  }
}

/// Staff: ask for a day off or give the shift to a colleague.
class _AskForm extends StatefulWidget {
  const _AskForm(this.plan, this.free);
  final Map plan;
  final List free; // colleagues without a shift that day
  @override
  State<_AskForm> createState() => _AskFormState();
}

class _AskFormState extends State<_AskForm> {
  String type = 'off';
  int to = 0;
  final reason = TextEditingController();

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      segmented(type, const {'off': 'Xin off', 'swap': 'Nhờ người làm thay'}, (v) => setState(() => type = v)),
      if (type == 'swap')
        group(header: 'Người làm thay', [
          if (widget.free.isEmpty) const CupertinoListTile(title: Text('Không còn ai trống lịch ngày này', style: TextStyle(color: C.muted))),
          for (final p in widget.free)
            CupertinoListTile(
              title: Text('${p['full_name']}'),
              trailing: to == i(p['id']) ? const Icon(CupertinoIcons.checkmark_alt, color: C.brown) : null,
              onTap: () => setState(() => to = i(p['id'])),
            ),
        ]),
      group(footer: 'Đơn chỉ có hiệu lực khi Leader duyệt. Lịch sẽ tự cập nhật cho mọi người.', [field('Lý do', reason, hint: 'VD: ốm, việc gia đình…')]),
      Btn('Gửi đơn', onPressed: type == 'swap' && to == 0
          ? null
          : () async {
              final ok = await run(context, () => Api.I.post('request_create', {'schedule_id': widget.plan['id'], 'type': type, 'to_user_id': type == 'swap' ? to : null, 'reason': reason.text.trim()}), 'Đã gửi đơn, chờ Leader duyệt');
              if (ok != null && context.mounted) Navigator.pop(context);
            }),
    ]);
  }
}

/// Leader: every request with approve / reject. Others: their own requests.
class RequestList extends StatelessWidget {
  const RequestList({super.key});

  @override
  Widget build(BuildContext context) {
    final lead = AppState.I.isLead;
    final me = i(AppState.I.user?['id']);
    return Loader(
      every: const Duration(minutes: 1),
      load: () => Api.I.get('requests'),
      builder: (r) {
        final items = rows(r['items']);
        return group(header: lead ? 'Đơn đổi ca / xin off' : 'Đơn của tôi', [
          if (items.isEmpty) const CupertinoListTile(title: Text('Chưa có đơn nào', style: TextStyle(color: C.muted))),
          for (final x in items)
            CupertinoListTile(
              title: Text('${lead ? '${x['full_name']} · ' : ''}${_reqType[x['type']]}${x['to_name'] == null ? '' : ' → ${x['to_name']}'}'),
              subtitle: Text('${_dm(x['day'])} ${x['start_time']}–${x['end_time']} · ${x['reason']}'),
              additionalInfo: Tag(_reqStatus[x['status']]!.$1, color: _reqStatus[x['status']]!.$2),
              onTap: x['status'] != 'pending'
                  ? null
                  : lead
                      ? () => sheet(context, 'Duyệt đơn', (_) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                            Text('${x['full_name']} ${_reqType[x['type']]!.toLowerCase()} ca ${_dm(x['day'])} ${x['start_time']}–${x['end_time']}${x['to_name'] == null ? '' : ', nhờ ${x['to_name']} làm thay'}.\nLý do: ${x['reason']}',
                                style: const TextStyle(color: C.text, height: 1.5)),
                            const SizedBox(height: 16),
                            Btn('Duyệt', onPressed: () async {
                              final ok = await run(context, () => Api.I.post('request_decide', {'id': x['id'], 'approve': true}), 'Đã duyệt, lịch đã cập nhật');
                              if (ok != null && context.mounted) Navigator.pop(context);
                            }),
                            const SizedBox(height: 10),
                            Btn('Từ chối', danger: true, outline: true, onPressed: () async {
                              final ok = await run(context, () => Api.I.post('request_decide', {'id': x['id'], 'approve': false}), 'Đã từ chối');
                              if (ok != null && context.mounted) Navigator.pop(context);
                            }),
                          ]))
                      : i(x['user_id']) == me
                          ? () async {
                              if (await confirm(context, 'Hủy đơn này?', ok: 'Hủy đơn', danger: true) && context.mounted) run(context, () => Api.I.post('request_cancel', {'id': x['id']}), 'Đã hủy đơn');
                            }
                          : null,
            ),
        ]);
      },
    );
  }
}
