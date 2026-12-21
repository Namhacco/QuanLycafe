import 'package:cupertino_ui/cupertino_ui.dart';

import '../api.dart';
import '../core.dart';

/// Order list. Cashiers only receive their own orders from the API.
class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key});
  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  int days = 0; // 0 = today

  @override
  Widget build(BuildContext context) {
    final from = isoDay(DateTime.now().subtract(Duration(days: days)));
    final cashier = AppState.I.isCashier;
    return Screen(
      title: cashier ? 'Hóa đơn của tôi' : 'Hóa đơn',
      eyebrow: 'Transactions',
      desc: cashier ? 'Bạn chỉ thấy hóa đơn do chính mình tạo.' : 'Chạm vào hóa đơn để xem chi tiết.',
      children: [
        segmented(days, const {0: 'Hôm nay', 6: '7 ngày', 29: '30 ngày'}, (v) => setState(() => days = v)),
        const SizedBox(height: 14),
        Loader(
          key: ValueKey(days),
          load: () => Api.I.get('orders', {'from': from}),
          builder: (r) => group([for (final o in rows(r['items'])) OrderTile(o)]),
        ),
      ],
    );
  }
}

class OrderTile extends StatelessWidget {
  const OrderTile(this.o, {super.key});
  final Map<String, dynamic> o;

  @override
  Widget build(BuildContext context) {
    final paid = o['status'] == 'paid';
    final service = o['order_type'] == 'dine_in' ? 'Bàn ${o['table_label'] ?? '—'}' : 'Mang đi';
    return CupertinoListTile(
      leading: Icon(paid ? CupertinoIcons.checkmark_seal_fill : CupertinoIcons.xmark_seal_fill, color: paid ? C.green : C.red),
      title: Text('${o['order_code']}', style: const TextStyle(fontSize: 14)),
      subtitle: Text('${hm(o['created_at'])} · $service · ${payLabel[o['payment_method']] ?? ''}'),
      additionalInfo: Text(money(o['total']), style: TextStyle(decoration: paid ? null : TextDecoration.lineThrough)),
      trailing: const CupertinoListTileChevron(),
      onTap: () => push(context, OrderDetail(i(o['id']))),
    );
  }
}

class OrderDetail extends StatelessWidget {
  const OrderDetail(this.id, {super.key});
  final int id;

  Future<void> cancel(BuildContext context) async {
    final reason = await prompt(context, 'Hủy hóa đơn?', message: 'Nguyên liệu đã trừ sẽ được hoàn lại kho.', hint: 'Lý do hủy');
    if (reason == null || reason.isEmpty || !context.mounted) return;
    await run(context, () => Api.I.post('order_cancel', {'id': id, 'reason': reason}), 'Đã hủy hóa đơn và hoàn kho');
  }

  @override
  Widget build(BuildContext context) {
    return Screen(title: 'Chi tiết hóa đơn', children: [
      Loader(
        load: () => Api.I.get('order', {'id': id}),
        builder: (r) {
          final o = Map<String, dynamic>.from(r['item'] as Map);
          return Column(children: [
            if (o['status'] == 'cancelled') Panel(child: Text('Đã hủy lúc ${o['cancelled_at']} — ${o['cancel_reason']}', style: const TextStyle(color: C.red))),
            Receipt(o),
            if (!AppState.I.isCashier && o['status'] == 'paid') Btn('Hủy & hoàn kho', danger: true, outline: true, onPressed: () => cancel(context)),
          ]);
        },
      ),
    ]);
  }
}

/// Receipt, same content as the printed one on the web.
class Receipt extends StatelessWidget {
  const Receipt(this.o, {super.key});
  final Map<String, dynamic> o;

  @override
  Widget build(BuildContext context) {
    final s = AppState.I.settings;
    final cash = o['cash_received'];
    Widget line(String a, String b, {bool bold = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(children: [
            Expanded(child: Text(a, style: TextStyle(fontWeight: bold ? FontWeight.w800 : null))),
            Text(b, style: TextStyle(fontWeight: bold ? FontWeight.w800 : null, fontSize: bold ? 17 : null)),
          ]),
        );
    const divider = Padding(padding: EdgeInsets.symmetric(vertical: 8), child: SizedBox(height: 1, width: double.infinity, child: ColoredBox(color: C.line)));
    return Panel(
      child: DefaultTextStyle.merge(
        style: const TextStyle(fontSize: 13, color: C.text),
        child: Column(children: [
          Text('${s['store_name'] ?? 'CafeFlow'}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          if ('${s['store_address'] ?? ''}'.isNotEmpty) Text('${s['store_address']}', textAlign: TextAlign.center, style: const TextStyle(color: C.muted)),
          divider,
          line('Số HĐ', '${o['order_code']}'),
          line('Thời gian', '${o['created_at']}'),
          line('Thu ngân', '${o['full_name'] ?? '—'}'),
          line('Phục vụ', o['order_type'] == 'dine_in' ? 'Tại quán · Bàn ${o['table_label'] ?? '—'}' : 'Mang đi'),
          divider,
          for (final x in rows(o['items'])) line('${x['item_name']}  × ${qty(x['quantity'])}', money(x['line_total'])),
          divider,
          if (d(o['discount']) > 0) line('Giảm giá', '−${money(o['discount'])}'),
          line('TỔNG', money(o['total']), bold: true),
          line('Thanh toán', payLabel[o['payment_method']] ?? ''),
          if (cash != null) line('Khách đưa', money(cash)),
          if (cash != null) line('Thối lại', money(d(cash) - d(o['total']))),
          if ('${o['note'] ?? ''}'.isNotEmpty) line('Ghi chú', '${o['note']}'),
          if ('${s['receipt_footer'] ?? ''}'.isNotEmpty) ...[divider, Text('${s['receipt_footer']}', textAlign: TextAlign.center)],
        ]),
      ),
    );
  }
}
