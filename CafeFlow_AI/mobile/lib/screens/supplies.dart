// Purchase list (Order NVL) and base preparations (Set up nguyên liệu) for leaders.
import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter/services.dart';

import '../api.dart';
import '../core.dart';

bool _need(Map x) => i(x['order_qty']) > 0 && i(x['stock_qty']) <= i(x['min_qty']);

/// Count the packs left; the app says how many to order (max − stock) and copies the order per supplier.
class SuppliesScreen extends StatelessWidget {
  const SuppliesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Screen(
      title: 'Đặt nguyên vật liệu',
      eyebrow: 'Order NVL',
      desc: 'Cần đặt = MAX − tồn, khi tồn ≤ MIN. Chạm vào món để nhập số tồn sau khi kiểm kho.',
      children: [
        Loader(
          load: () => Api.I.get('supplies'),
          builder: (r) {
            final items = rows(r['items']);
            final need = items.where(_need).toList();
            final bySupplier = <String, List>{};
            for (final x in need) {
              bySupplier.putIfAbsent('${x['supplier'] ?? 'Khác'}', () => []).add(x);
            }
            final text = bySupplier.entries.map((e) => '${e.key}:\n${e.value.map((x) => '- ${x['name']}: ${x['order_qty']}').join('\n')}').join('\n\n');
            return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (need.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: Btn('Sao chép đơn đặt (${need.length} món)', onPressed: () {
                    Clipboard.setData(ClipboardData(text: 'ĐƠN ĐẶT NVL ${isoDay(DateTime.now())}\n\n$text'));
                    toast(context, 'Đã sao chép đơn đặt hàng');
                  }),
                ),
              for (final e in {for (final x in items) '${x['supplier'] ?? 'Khác'}': items.where((y) => '${y['supplier'] ?? 'Khác'}' == '${x['supplier'] ?? 'Khác'}')}.entries)
                group(header: e.key, [
                  for (final x in e.value)
                    CupertinoListTile(
                      title: Text('${x['name']}'),
                      subtitle: Text('Tồn ${x['stock_qty']} · Min ${x['min_qty']} · Max ${x['max_qty']}${x['note'] != null ? ' · ${x['note']}' : ''}'),
                      additionalInfo: _need(x) ? Tag('Đặt ${x['order_qty']}', color: C.orange) : const Tag('Đủ', color: C.green),
                      onTap: () => sheet(context, '${x['name']}', (_) => _Count(Map<String, dynamic>.from(x))),
                    ),
                ]),
            ]);
          },
        ),
      ],
    );
  }
}

class _Count extends StatefulWidget {
  const _Count(this.x);
  final Map<String, dynamic> x;
  @override
  State<_Count> createState() => _CountState();
}

class _CountState extends State<_Count> {
  late final stock = TextEditingController(text: '${widget.x['stock_qty']}');
  late final min = TextEditingController(text: '${widget.x['min_qty']}');
  late final max = TextEditingController(text: '${widget.x['max_qty']}');

  @override
  Widget build(BuildContext context) => Column(children: [
        group([field('Tồn hiện tại', stock, number: true), field('Min', min, number: true), field('Max', max, number: true)]),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Btn('Lưu', onPressed: () async {
            final ok = await run(context, () => Api.I.post('supply_save', {
                  'id': widget.x['id'], 'stock_qty': int.tryParse(stock.text) ?? 0, 'min_qty': int.tryParse(min.text) ?? 0, 'max_qty': int.tryParse(max.text) ?? 0,
                }), 'Đã cập nhật tồn');
            if (ok != null && context.mounted) Navigator.of(context).pop();
          }),
        ),
      ]);
}

/// Base preparations made in batches: ingredients + method.
class PrepsScreen extends StatelessWidget {
  const PrepsScreen({super.key});

  @override
  Widget build(BuildContext context) => Screen(title: 'Set up nguyên liệu', eyebrow: 'Base preparations', children: [
        Loader(
          load: () => Api.I.get('preps'),
          builder: (r) => Column(children: [
            for (final p in rows(r['items']))
              Panel(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${p['name']}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: C.text)),
                  const SizedBox(height: 6),
                  Text('${p['ingredients']}', style: const TextStyle(color: C.caramel, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Text('${p['method']}', style: const TextStyle(color: C.text, height: 1.4)),
                ]),
              ),
          ]),
        ),
      ]);
}
