// Attendance (check in / out) and payslips.
import 'dart:async';

import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../api.dart';
import '../core.dart';

/// Shift status + personal QR. Check-in happens only at the store kiosk (QR + face), so nobody can check in for someone else.
class ShiftCard extends StatelessWidget {
  const ShiftCard(this.open, {super.key});
  final Map? open;

  @override
  Widget build(BuildContext context) {
    final on = open != null;
    return Panel(
      title: 'Ca làm của bạn',
      trailing: Tag(on ? 'Đang trong ca' : 'Chưa vào ca', color: on ? C.green : C.muted),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(on ? 'Vào ca lúc ${hm(open!['check_in'])}. Quét lại mã ở kiosk để kết thúc ca.' : 'Mở mã QR, đưa vào camera kiosk ở quầy rồi nhìn thẳng vào camera.',
            style: const TextStyle(color: C.muted)),
        const SizedBox(height: 12),
        Btn(on ? 'Mã kết thúc ca' : 'Mã vào ca', onPressed: () => sheet(context, 'Mã chấm công', (_) => const MyQr())),
      ]),
    );
  }
}

/// QR that changes every minute, so a screenshot cannot be reused.
class MyQr extends StatefulWidget {
  const MyQr({super.key});
  @override
  State<MyQr> createState() => _MyQrState();
}

class _MyQrState extends State<MyQr> {
  String token = '';
  int left = 0;
  Timer? timer;

  Future<void> load() async {
    final r = await Api.I.get('my_qr');
    if (!mounted) return;
    setState(() {
      token = '${r['token']}';
      left = i(r['expires_in']) - 5;
    });
  }

  @override
  void initState() {
    super.initState();
    load();
    timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() => left--);
      if (left == 0) load();
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      const SizedBox(height: 10),
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(20)),
        child: token.isEmpty ? const SizedBox(width: 240, height: 240, child: CupertinoActivityIndicator()) : QrImageView(data: token, size: 240),
      ),
      const SizedBox(height: 12),
      Text('Đưa mã vào camera kiosk ở quầy · đổi mã sau ${left.clamp(0, 99)}s', style: const TextStyle(color: C.muted)),
    ]);
  }
}

/// Who is working now (leader / owner).
Widget onShiftGroup(List people) => group(header: 'Đang trong ca · ${people.length} người', [
      for (final p in people)
        CupertinoListTile(title: Text('${p['full_name']}'), subtitle: Text('${roleLabel[p['role']]}'), additionalInfo: Text('từ ${hm(p['check_in'])}')),
    ]);

/// Month picker row: ‹ 12/2026 ›
Widget monthBar(String month, ValueChanged<String> onChanged) {
  final y = int.parse(month.substring(0, 4)), m = int.parse(month.substring(5));
  String shift(int k) {
    final t = DateTime(y, m + k);
    return '${t.year}-${'${t.month}'.padLeft(2, '0')}';
  }

  return Row(mainAxisAlignment: MainAxisAlignment.center, children: [
    CupertinoButton(onPressed: () => onChanged(shift(-1)), child: const Icon(CupertinoIcons.chevron_left)),
    Text('Tháng ${month.substring(5)}/$y', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: C.text)),
    CupertinoButton(onPressed: month == thisMonth() ? null : () => onChanged(shift(1)), child: const Icon(CupertinoIcons.chevron_right)),
  ]);
}

class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key});
  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  String month = thisMonth();
  bool all = AppState.I.isLead;

  @override
  Widget build(BuildContext context) {
    return Screen(title: 'Chấm công', eyebrow: 'Time & attendance', desc: 'Giờ công dùng để tính lương cuối tháng.', children: [
      monthBar(month, (v) => setState(() => month = v)),
      if (AppState.I.isLead) ...[segmented(all, const {true: 'Cả quán', false: 'Của tôi'}, (v) => setState(() => all = v)), const SizedBox(height: 14)],
      Loader(
        key: ValueKey('$month$all'),
        load: () => Api.I.get('attendance', {'month': month, if (all) 'all': '1'}),
        builder: (r) {
          final items = rows(r['items']);
          final hours = items.fold<double>(0, (s, x) => s + d(x['hours']));
          return Column(children: [
            ShiftCard(r['open'] as Map?),
            if (AppState.I.isLead) onShiftGroup(rows(r['on_shift'])),
            group(header: '${items.length} ca · ${qty(hours)} giờ', [
              for (final x in items)
                CupertinoListTile(
                  title: Text(all ? '${x['full_name']}' : '${x['check_in']}'.substring(0, 10)),
                  subtitle: Text('${all ? '${'${x['check_in']}'.substring(0, 10)} · ' : ''}${hm(x['check_in'])} – ${x['check_out'] == null ? 'đang làm' : hm(x['check_out'])}${i(x['late_minutes']) > 0 ? ' · trễ ${x['late_minutes']}p −${money(x['late_penalty'])}' : ''}${x['note'] == null ? '' : ' · ${x['note']}'}'),
                  additionalInfo: Text('${qty(x['hours'])} giờ'),
                ),
            ]),
          ]);
        },
      ),
    ]);
  }
}

class PayrollScreen extends StatefulWidget {
  const PayrollScreen({super.key});
  @override
  State<PayrollScreen> createState() => _PayrollScreenState();
}

class _PayrollScreenState extends State<PayrollScreen> {
  String month = thisMonth();

  @override
  Widget build(BuildContext context) {
    final owner = AppState.I.isLead; // owner + leader see everyone
    return Screen(
      title: owner ? 'Bảng lương' : 'Phiếu lương',
      eyebrow: owner ? 'Payroll' : 'My payslip',
      desc: owner ? 'Tính real time. Chạm một nhân viên để xem chi tiết, đổi part/full-time, nhập phụ cấp, thưởng, khấu trừ.' : 'Cập nhật real time mỗi 30 giây, gồm cả ca đang làm.',
      children: [
        monthBar(month, (v) => setState(() => month = v)),
        Loader(
          key: ValueKey(month),
          every: const Duration(seconds: 30), // real time
          load: () => Api.I.get('payroll', {'month': month}),
          builder: (r) {
            final items = rows(r['items']);
            if (!owner) return items.isEmpty ? const Empty('Chưa có dữ liệu lương') : payslip(items.first);
            return Column(children: [
              Stat('Tổng thực lĩnh', money(items.fold<double>(0, (s, x) => s + d(x['net']))), CupertinoIcons.money_dollar_circle),
              group([
                for (final x in items)
                  CupertinoListTile(
                    title: Text('${x['full_name']}'),
                    subtitle: Text('${x['pay_type'] == 'full' ? 'Full-time' : 'Part-time'} · ${qty(x['cong'])} công · ${qty(x['hours'])} giờ${d(x['penalty']) > 0 ? ' · phạt ${money(x['penalty'])}' : ''}${i(x['working']) > 0 ? ' · trong ca' : ''}'),
                    additionalInfo: Text(money(x['net']), style: const TextStyle(fontWeight: FontWeight.w700, color: C.text)),
                    trailing: const CupertinoListTileChevron(),
                    onTap: () => sheet(context, '${x['full_name']}', (_) => _Adjust(x, month)),
                  ),
              ]),
            ]);
          },
        ),
      ],
    );
  }
}

/// One employee's payslip, line by line.
Widget payslip(Map x) {
  Widget line(String k, String v, {bool bold = false}) =>
      CupertinoListTile(title: Text(k, style: TextStyle(fontWeight: bold ? FontWeight.w800 : null)), additionalInfo: Text(v, style: TextStyle(fontWeight: bold ? FontWeight.w800 : null, color: C.text)));
  final full = x['pay_type'] == 'full';
  return group(footer: 'Giờ chỉ tính trong ca đã xếp. Phụ cấp khi ca ≥ 6 giờ. OT ×2, phải được leader duyệt. Ca đang làm tính đến hiện tại.', [
    line('Hình thức', full ? 'Full-time · ${money(x['base_salary'])}' : 'Part-time · theo giờ'),
    line('Ngày làm · Công', '${qty(x['days'])} ngày · ${qty(x['cong'])} công'),
    line('Giờ 05–19h · 19–23h · 23–05h', '${qty(x['hours_day'])} · ${qty(x['hours_eve'])} · ${qty(x['hours_night'])}'),
    line('Tổng giờ', '${qty(x['hours'])} giờ${i(x['working']) > 0 ? ' (đang trong ca)' : ''}'),
    line(full ? 'Lương cơ bản theo công' : 'Lương theo giờ', money(x['salary'] ?? x['base'])),
    line('Phụ cấp', '+${money(x['allowance'])}'),
    line('Tăng ca OT (${qty(x['ot_hours'])} giờ)', '+${money(x['ot_pay'])}'),
    line('Thưởng', '+${money(x['bonus'])}'),
    line('Phụ cấp thêm', '+${money(x['extra_allowance'])}'),
    line('Khấu trừ', '−${money(x['deduction'])}'),
    line('Phạt đi trễ (${x['late_count']} lần · ${x['late_minutes']}p)', '−${money(x['penalty'])}'),
    if ('${x['note'] ?? ''}'.isNotEmpty) line('Ghi chú', '${x['note']}'),
    line('Thực lĩnh tới hiện tại', money(x['net']), bold: true),
  ]);
}

/// Owner / leader: pay type, allowance, bonus, deduction for one employee and month.
class _Adjust extends StatefulWidget {
  const _Adjust(this.row, this.month);
  final Map row;
  final String month;
  @override
  State<_Adjust> createState() => _AdjustState();
}

class _AdjustState extends State<_Adjust> {
  late final bonus = TextEditingController(text: '${d(widget.row['bonus']).round()}');
  late final deduction = TextEditingController(text: '${d(widget.row['deduction']).round()}');
  late final allowance = TextEditingController(text: '${d(widget.row['extra_allowance']).round()}');
  late final base = TextEditingController(text: '${d(widget.row['base_salary']) > 0 ? d(widget.row['base_salary']).round() : 6500000}');
  late String type = '${widget.row['pay_type'] ?? 'part'}';
  late final note = TextEditingController(text: '${widget.row['note'] ?? ''}');

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      payslip(widget.row),
      group(header: 'Hình thức lương', [
        Padding(padding: const EdgeInsets.all(12), child: segmented(type, const {'part': 'Part-time', 'full': 'Full-time'}, (v) => setState(() => type = v))),
        if (type == 'full') field('Lương cơ bản / tháng', base, number: true),
      ]),
      group(header: 'Điều chỉnh tháng ${widget.month.substring(5)}', [
        field('Thưởng (₫)', bonus, number: true),
        field('Phụ cấp thêm (₫)', allowance, number: true),
        field('Khấu trừ (₫)', deduction, number: true),
        field('Ghi chú', note, hint: 'VD: thưởng chuyên cần'),
      ]),
      Btn('Lưu', onPressed: () async {
        final ok = await run(context, () async {
          await Api.I.post('team_pay', {'id': widget.row['user_id'], 'pay_type': type, 'base_salary': d(base.text)});
          return Api.I.post('payroll_adjust', {
            'user_id': widget.row['user_id'], 'month': widget.month,
            'bonus': d(bonus.text), 'allowance': d(allowance.text), 'deduction': d(deduction.text), 'note': note.text.trim(),
          });
        }, 'Đã lưu');
        if (ok != null && context.mounted) Navigator.pop(context);
      }),
    ]);
  }
}
