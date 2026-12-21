// Daily shift report, expenses and alerts.
import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter/services.dart';

import '../api.dart';
import '../core.dart';

const _source = {'ket': 'Tiền két', 'du_phong': 'Quỹ dự phòng'};

/// Cashier: today's expenses. Leader / owner: the whole report, closing and the text for the group chat.
class DailyScreen extends StatelessWidget {
  const DailyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final lead = AppState.I.isLead;
    return Screen(
      title: lead ? 'Báo cáo ca' : 'Chi tiêu',
      eyebrow: lead ? 'Daily shift report' : 'Daily expenses',
      desc: lead ? 'Tự tính từ hóa đơn. Chỉ cần ghi khoản chi và đếm tiền khi chốt.' : 'Ghi mọi khoản chi lấy từ két hoặc quỹ dự phòng.',
      trailing: CupertinoButton(padding: EdgeInsets.zero, onPressed: () => sheet(context, 'Ghi khoản chi', (_) => const _NewExpense()), child: const Icon(CupertinoIcons.add)),
      children: [
        lead
            ? Loader(load: () => Api.I.get('daily_report'), builder: (r) => _Report(Map<String, dynamic>.from(r['report'] as Map)))
            : Loader(load: () => Api.I.get('expenses'), builder: (r) => _expenses(context, rows(r['items']), mineOnly: true)),
      ],
    );
  }
}

Widget _expenses(BuildContext context, List items, {bool mineOnly = false}) => group(header: 'Khoản chi', [
      for (final e in items)
        CupertinoListTile(
          title: Text('${e['description']}'),
          subtitle: Text('${_source[e['source']]} · ${e['full_name']}'),
          additionalInfo: Text(money(e['amount']), style: const TextStyle(fontWeight: FontWeight.w700, color: C.text)),
          onTap: mineOnly && i(e['created_by']) != i(AppState.I.user?['id'])
              ? null
              : () async {
                  if (await confirm(context, 'Xóa khoản chi này?', ok: 'Xóa', danger: true) && context.mounted) {
                    run(context, () => Api.I.post('expense_delete', {'id': e['id']}), 'Đã xóa');
                  }
                },
        ),
    ]);

class _Report extends StatelessWidget {
  const _Report(this.r);
  final Map<String, dynamic> r;

  @override
  Widget build(BuildContext context) {
    Widget line(String k, Object v, {bool bold = false}) => CupertinoListTile(
          title: Text(k, style: TextStyle(fontWeight: bold ? FontWeight.w800 : null)),
          additionalInfo: Text(v is String ? v : money(v), style: TextStyle(color: C.text, fontWeight: bold ? FontWeight.w800 : null)),
        );
    final bills = rows(r['bills']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      grid([
        Stat('Doanh thu', money(r['revenue']), CupertinoIcons.doc_text, hint: '${r['orders']} hóa đơn'),
        Stat('Tiền mặt', money(r['cash']), CupertinoIcons.money_dollar, hint: 'Còn lại ${money(r['remain'])}'),
        Stat('${r['bank1_name']}', money(r['bank1']), CupertinoIcons.building_2_fill, hint: '${r['bank2_name']}: ${money(r['bank2'])}'),
        Stat('Tổng chi', money(r['total_spent']), CupertinoIcons.cart, hint: 'Dự phòng ${money(r['chi_dp'])}'),
      ]),
      group(header: 'Bill giảm giá · ${money(r['discount'])}', [
        for (final b in bills)
          CupertinoListTile(
            title: Text('${b['discount_reason']} · ${b['table_label'] ?? 'Mang đi'}'),
            subtitle: Text('Bill ${'${b['id']}'.padLeft(6, '0')} · ${b['full_name']}'),
            additionalInfo: Text('${i(b['discount_percent']) > 0 ? '${b['discount_percent']}% · ' : ''}-${money(b['discount'])}'),
          ),
      ]),
      _expenses(context, rows(r['expenses'])),
      group(header: 'Tiền mặt & quỹ', [
        line('Tiền két đầu ca', r['opening_cash']),
        line('Tiền mặt bán được', r['cash']),
        line('Chi két', r['chi_ket']),
        line('Dự phòng ${money(r['reserve'])} · đã chi', r['chi_dp']),
        line('RF TDP (refill)', r['refill']),
        line('Còn lại', r['remain'], bold: true),
        line('Két phải có', r['expected_drawer']),
        line('Dư / thiếu', r['surplus'] == null ? '—' : money(r['surplus'])),
      ], footer: r['closed'] == null ? 'Chưa chốt ca.' : 'Đã chốt bởi ${r['closed']['closed_by_name']} lúc ${hm(r['closed']['closed_at'])}.'),
      Btn(r['closed'] == null ? 'Đếm tiền & chốt ca' : 'Chốt lại ca', onPressed: () => sheet(context, 'Chốt ca', (_) => _Close(r))),
      const SizedBox(height: 10),
      Btn('Sao chép báo cáo gửi nhóm', outline: true, onPressed: () async {
        await Clipboard.setData(ClipboardData(text: '${r['text']}'));
        if (context.mounted) toast(context, 'Đã sao chép — dán vào nhóm Zalo');
      }),
      const SizedBox(height: 14),
      Panel(child: Text('${r['text']}', style: const TextStyle(fontFamily: 'monospace', fontSize: 12, height: 1.5, color: C.text))),
    ]);
  }
}

class _Close extends StatefulWidget {
  const _Close(this.r);
  final Map<String, dynamic> r;
  @override
  State<_Close> createState() => _CloseState();
}

class _CloseState extends State<_Close> {
  late final opening = TextEditingController(text: '${d(widget.r['opening_cash']).round()}');
  late final counted = TextEditingController(text: widget.r['counted_cash'] == null ? '' : '${d(widget.r['counted_cash']).round()}');
  final note = TextEditingController();

  @override
  Widget build(BuildContext context) {
    final expected = d(opening.text) + d(widget.r['remain']);
    return Column(children: [
      group(footer: 'Lấy ${money(widget.r['refill'])} từ tiền mặt bỏ lại quỹ dự phòng. Két phải có ${money(expected)}.', [
        field('Tiền két đầu ca', opening, number: true),
        field('Tiền đếm được', counted, number: true, hint: '${expected.round()}'),
        field('Ghi chú', note, hint: 'Tips, chênh lệch…'),
      ]),
      Btn('Chốt ca', onPressed: () async {
        final ok = await run(context, () => Api.I.post('daily_close', {'opening_cash': d(opening.text), 'counted_cash': counted.text.isEmpty ? null : d(counted.text), 'note': note.text}), 'Đã chốt ca');
        if (ok != null && context.mounted) Navigator.pop(context);
      }),
    ]);
  }
}

class _NewExpense extends StatefulWidget {
  const _NewExpense();
  @override
  State<_NewExpense> createState() => _NewExpenseState();
}

class _NewExpenseState extends State<_NewExpense> {
  final amount = TextEditingController(), text = TextEditingController();
  String source = 'ket';

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      segmented(source, _source, (v) => setState(() => source = v)),
      const SizedBox(height: 12),
      group(footer: 'Chi từ quỹ dự phòng sẽ được refill từ tiền mặt khi chốt ca.', [
        field('Số tiền (₫)', amount, number: true, hint: '354000'),
        field('Nội dung', text, hint: 'Nhận trái cây, Kamereo…'),
      ]),
      Btn('Lưu', onPressed: () async {
        final ok = await run(context, () => Api.I.post('expense_add', {'amount': d(amount.text), 'description': text.text.trim(), 'source': source}), 'Đã ghi khoản chi');
        if (ok != null && context.mounted) Navigator.pop(context);
      }),
    ]);
  }
}

/// Stock to order now and store issues.
class AlertsScreen extends StatelessWidget {
  const AlertsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    const colors = {'bad': C.red, 'warning': C.orange, 'neutral': C.muted};
    return Screen(title: 'Thông báo', eyebrow: 'Cần xử lý', children: [
      Loader(
        load: () => Api.I.get('alerts'),
        builder: (r) {
          final items = rows(r['items']);
          if (items.isEmpty) return const Empty('Không có gì cần xử lý. Kho đang đủ hàng.', icon: CupertinoIcons.checkmark_seal);
          return group([
            for (final a in items)
              CupertinoListTile(
                leading: Icon(CupertinoIcons.exclamationmark_circle_fill, color: colors[a['level']] ?? C.muted),
                title: Text('${a['title']}'),
                subtitle: Text('${a['text']}', maxLines: 2),
              ),
          ]);
        },
      ),
      Loader(
        load: () => Api.I.get('forecast'),
        builder: (r) => group(header: 'Dự báo kho (14 ngày gần nhất)', [
          for (final f in rows(r['items']).where((f) => f['status'] != 'ok'))
            CupertinoListTile(
              title: Text('${f['name']}'),
              subtitle: Text('Tồn ${qty(f['stock_qty'])} ${f['unit']}${f['days_left'] == null ? '' : ' · đủ ~${qty(f['days_left'])} ngày'}'),
              additionalInfo: Text(d(f['order_qty']) > 0 ? 'Nhập ${qty(f['order_qty'])} ${f['unit']}' : ''),
            ),
        ]),
      ),
    ]);
  }
}
