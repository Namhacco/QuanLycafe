import 'package:cupertino_ui/cupertino_ui.dart';

import '../api.dart';
import '../core.dart';
import 'orders.dart';
import 'daily.dart';
import 'staff.dart';

class DashboardScreen extends StatelessWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Screen(
      title: 'Tổng quan',
      eyebrow: 'Operations overview',
      trailing: CupertinoButton(padding: EdgeInsets.zero, onPressed: () => push(context, const AlertsScreen()), child: const Icon(CupertinoIcons.bell)),
      children: [
        Loader(
          load: () => Api.I.get('overview'),
          builder: (r) => _Body(Map<String, dynamic>.from(r['stats'] as Map)),
        ),
      ],
    );
  }
}

class _Body extends StatelessWidget {
  const _Body(this.s);
  final Map<String, dynamic> s;

  @override
  Widget build(BuildContext context) {
    final mine = s['scope'] == 'mine'; // cashier: only their own sales
    final low = rows(s['low_items']);
    final top = rows(s['top_items']);
    final recent = rows(s['recent']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _Welcome(mine: mine),
      grid([
        Stat(mine ? 'Doanh thu của bạn' : 'Doanh thu hôm nay', money(s['revenue']), CupertinoIcons.money_dollar_circle, hint: 'Hôm qua: ${money(s['revenue_yesterday'])}'),
        Stat('Số hóa đơn', qty(s['orders']), CupertinoIcons.doc_text, hint: 'Trong ngày'),
        s['gross_profit_today'] == null // only the owner sees profit
            ? Stat('Món đang bán', qty(s['menu_count']), CupertinoIcons.square_list, hint: 'Trong thực đơn')
            : Stat('Lãi gộp ước tính', money(s['gross_profit_today']), CupertinoIcons.graph_square, hint: 'Chưa trừ vận hành'),
        Stat('Cảnh báo kho', qty(s['low_stock']), CupertinoIcons.cube_box, hint: 'Dưới ngưỡng'),
      ]),
      ShiftCard(s['my_shift'] as Map?),
      if (!mine) onShiftGroup(rows(s['on_shift'])),
      Panel(
        title: 'Doanh thu theo giờ hôm nay',
        child: Bars([for (final h in rows(s['hourly'])) ('${h['hour']}h', d(h['revenue']))]),
      ),
      Panel(
        title: 'Món bán chạy',
        child: top.isEmpty
            ? const Empty('Chưa có số liệu bán hàng')
            : Column(children: [
                for (final (k, x) in top.indexed)
                  CupertinoListTile(
                    padding: EdgeInsets.zero,
                    leading: Text('0${k + 1}', style: const TextStyle(color: C.caramel, fontWeight: FontWeight.w800)),
                    title: Text('${x['item_name']}'),
                    additionalInfo: Text('${qty(x['qty'])} ly'),
                  ),
              ]),
      ),
      if (low.isNotEmpty)
        Panel(
          title: 'Nguyên liệu cần nhập',
          child: Column(children: [
            for (final x in low)
              CupertinoListTile(padding: EdgeInsets.zero, title: Text('${x['name']}'), trailing: Tag('${qty(x['stock_qty'])} ${x['unit']}', color: C.orange)),
          ]),
        ),
      Panel(
        title: mine ? 'Hóa đơn bạn vừa tạo' : 'Hóa đơn mới nhất',
        child: recent.isEmpty ? const Empty('Chưa có hóa đơn') : Column(children: [for (final o in recent) OrderTile(o)]),
      ),
    ]);
  }
}

/// The web's "CAFEFLOW CONTROL CENTER" banner.
class _Welcome extends StatelessWidget {
  const _Welcome({required this.mine});
  final bool mine;

  @override
  Widget build(BuildContext context) {
    const white = Color(0xFFFFFFFF);
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: const LinearGradient(colors: [C.brown, C.coffee], begin: Alignment.topLeft, end: Alignment.bottomRight),
      ),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Eyebrow('CafeFlow control center', color: Color(0xFFF3D3A8)),
            const SizedBox(height: 8),
            Text('Xin chào, ${AppState.I.name}', style: const TextStyle(color: white, fontSize: 20, fontWeight: FontWeight.w800)),
            const Text('một ngày vận hành mượt.', style: TextStyle(color: Color(0xFFF3D3A8), fontSize: 17, fontStyle: FontStyle.italic)),
            const SizedBox(height: 6),
            Text(mine ? 'Số liệu bên dưới là của ca bạn hôm nay.' : 'Theo dõi toàn bộ hoạt động của quán.', style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 13)),
          ]),
        ),
        const Text('☕', style: TextStyle(fontSize: 52)),
      ]),
    );
  }
}
