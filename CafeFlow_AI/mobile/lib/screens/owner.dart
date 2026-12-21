// Owner only: the month's revenue, where the money goes and the profit left.
import 'package:cupertino_ui/cupertino_ui.dart';

import '../api.dart';
import '../core.dart';

class OwnerScreen extends StatefulWidget {
  const OwnerScreen({super.key});
  @override
  State<OwnerScreen> createState() => _OwnerScreenState();
}

class _OwnerScreenState extends State<OwnerScreen> {
  DateTime month = DateTime.now();
  String get key => '${month.year}-${month.month.toString().padLeft(2, '0')}';
  void shift(int by) => setState(() => month = DateTime(month.year, month.month + by));

  @override
  Widget build(BuildContext context) {
    return Screen(
      title: 'Tiền quán',
      eyebrow: 'Owner overview',
      desc: 'Doanh thu, NVL, chi tiêu, lương, bill cổ đông và lãi tháng ${month.month}/${month.year}.',
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        CupertinoButton(padding: EdgeInsets.zero, onPressed: () => shift(-1), child: const Icon(CupertinoIcons.chevron_left)),
        CupertinoButton(padding: EdgeInsets.zero, onPressed: key == thisMonth() ? null : () => shift(1), child: const Icon(CupertinoIcons.chevron_right)),
      ]),
      children: [
        Loader(
          key: ValueKey(key),
          every: const Duration(minutes: 1),
          load: () => Api.I.get('owner_summary', {'month': key}),
          builder: (r) {
            final t = Map<String, dynamic>.from(r['totals'] as Map);
            String pct(Object? v) => d(t['revenue']) > 0 ? ' · ${(d(v) / d(t['revenue']) * 100).toStringAsFixed(1)}%' : '';
            return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              grid([
                Stat('Doanh thu', money(t['revenue']), CupertinoIcons.graph_square, hint: '${qty(t['bills'])} bill'),
                Stat('Lương nhân viên', money(t['payroll']), CupertinoIcons.person_2, hint: '${qty(t['hours'])} giờ'),
                Stat('Bill cổ đông', money(t['shareholder']), CupertinoIcons.star, hint: '${t['shareholder_bills']} bill'),
                Stat('Lãi ròng', money(t['profit']), CupertinoIcons.money_dollar_circle, hint: 'Biên lãi${pct(t['profit'])}'),
              ]),
              group(header: 'Dòng tiền', footer: 'Giá vốn theo công thức. Lương real time, đã trừ phạt trễ.', [
                _line('Doanh thu thực', money(t['revenue']), bold: true),
                _line('Giảm giá / miễn phí', '−${money(t['discount'])}'),
                _line('Giá vốn NVL', '−${money(t['cost'])}${pct(t['cost'])}'),
                _line('Chi tiêu két + dự phòng', '−${money(t['expenses'])}${pct(t['expenses'])}'),
                _line('Lương nhân viên', '−${money(t['payroll'])}${pct(t['payroll'])}'),
                _line('Lãi ròng', money(t['profit']), bold: true),
              ]),
              Panel(child: Bars([for (final x in rows(r['days'])) ('${x['day']}'.substring(8), d(x['revenue']))])),
              group(header: 'Lương nhân viên', [
                for (final p in rows(r['payroll']))
                  _line('${p['full_name']}', money(p['net']), sub: '${qty(p['hours'])} giờ${d(p['penalty']) > 0 ? ' · phạt ${money(p['penalty'])}' : ''}'),
              ]),
              group(header: 'Bill cổ đông', [
                for (final b in rows(r['shareholder_bills']).take(30))
                  _line('${b['table_label'] ?? 'Mang đi'} · ${hm(b['created_at'])} ${'${b['created_at']}'.substring(8, 10)}/${'${b['created_at']}'.substring(5, 7)}',
                      money(b['value']), sub: '${b['full_name']}'),
                if (rows(r['shareholder_bills']).isEmpty) _line('Không có', ''),
              ]),
              group(header: 'Món bán chạy', [for (final x in rows(r['top'])) _line('${x['item_name']}', money(x['revenue']), sub: '${qty(x['qty'])} ly')]),
            ]);
          },
        ),
      ],
    );
  }
}

Widget _line(String title, String value, {String? sub, bool bold = false}) => CupertinoListTile(
      title: Text(title, style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w500)),
      subtitle: sub == null ? null : Text(sub),
      additionalInfo: Text(value, style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w600, color: C.text)),
    );
