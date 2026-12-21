import 'package:cupertino_ui/cupertino_ui.dart';

import '../api.dart';
import '../core.dart';

/// Stock list. Everyone can view; only managers/admins can restock or count.
class InventoryScreen extends StatefulWidget {
  const InventoryScreen({super.key});
  @override
  State<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends State<InventoryScreen> {
  bool lowOnly = false;

  bool isLow(Map x) => d(x['stock_qty']) <= d(x['min_qty']);

  /// Action sheet → amount prompt → API.
  Future<void> actions(Map<String, dynamic> x) async {
    final mode = await showCupertinoModalPopup<String>(
      context: context,
      builder: (c) => CupertinoActionSheet(
        title: Text('${x['name']}'),
        message: Text('Tồn hiện tại: ${qty(x['stock_qty'])} ${x['unit']}'),
        actions: [
          CupertinoActionSheetAction(onPressed: () => Navigator.pop(c, 'restock'), child: const Text('Nhập kho')),
          CupertinoActionSheetAction(onPressed: () => Navigator.pop(c, 'adjust'), child: const Text('Kiểm kê (số đếm thực tế)')),
        ],
        cancelButton: CupertinoActionSheetAction(onPressed: () => Navigator.pop(c), child: const Text('Hủy')),
      ),
    );
    if (mode == null || !mounted) return;
    final restock = mode == 'restock';
    final value = await prompt(context, restock ? 'Nhập kho' : 'Kiểm kê',
        message: restock ? 'Số lượng nhập (${x['unit']})' : 'Số đếm thực tế (${x['unit']})', number: true, initial: restock ? '' : qty(x['stock_qty']).replaceAll('.', ''));
    final n = double.tryParse((value ?? '').replaceAll(',', '.'));
    if (n == null || !mounted) return;
    await run(
      context,
      () => Api.I.post(restock ? 'restock' : 'stock_adjust', {'ingredient_id': x['id'], restock ? 'qty' : 'counted_qty': n}),
      restock ? 'Đã nhập kho' : 'Đã cập nhật kiểm kê',
    );
  }

  @override
  Widget build(BuildContext context) {
    final cashier = AppState.I.isCashier;
    return Screen(
      title: 'Kho nguyên liệu',
      eyebrow: 'Inventory control',
      desc: cashier ? 'Bạn chỉ xem tồn kho. Nhập kho và kiểm kê do Quản lý thực hiện.' : 'Chạm vào nguyên liệu để nhập kho hoặc kiểm kê.',
      children: [
        segmented(lowOnly, const {false: 'Tất cả', true: 'Sắp hết'}, (v) => setState(() => lowOnly = v)),
        const SizedBox(height: 14),
        Loader(
          load: () => Api.I.get('ingredients'),
          builder: (r) => group([
            for (final x in rows(r['items']).where((x) => !lowOnly || isLow(x)))
              CupertinoListTile(
                title: Text('${x['name']}'),
                subtitle: Text('Ngưỡng: ${qty(x['min_qty'])} ${x['unit']}${x['unit_cost'] == null ? '' : ' · ${money(x['unit_cost'])}/${x['unit']}'}'),
                additionalInfo: Text('${qty(x['stock_qty'])} ${x['unit']}'),
                trailing: Tag(isLow(x) ? 'Sắp hết' : 'Đủ', color: isLow(x) ? C.orange : C.green),
                onTap: cashier ? null : () => actions(x),
              ),
          ]),
        ),
      ],
    );
  }
}
