import 'dart:math';

import 'package:cupertino_ui/cupertino_ui.dart';

import '../api.dart';
import '../core.dart';
import 'orders.dart';

const discountReasons = ['Khách quen', 'Nhân viên', 'Bảo vệ', 'DJ', 'Cổ đông', 'Order lỗi', 'Khác'];

/// Point of sale: step 1 choose a table (or take away), step 2 choose drinks, then pay in a sheet.
class PosScreen extends StatefulWidget {
  const PosScreen({super.key});
  @override
  State<PosScreen> createState() => _PosScreenState();
}

class _PosScreenState extends State<PosScreen> {
  String? seat; // null = choosing, '' = take away, otherwise the table name
  final cart = <int, int>{}; // menu id → quantity
  List<Map<String, dynamic>> menu = [];
  int category = 0;
  String search = '';

  int get count => cart.values.fold(0, (a, b) => a + b);
  double get subtotal => menu.fold(0, (s, m) => s + d(m['price']) * (cart[i(m['id'])] ?? 0));
  String get seatLabel => seat == null || seat!.isEmpty ? 'Mang đi' : 'Bàn $seat';

  void add(int id, int delta) => setState(() {
        final n = (cart[id] ?? 0) + delta;
        n > 0 ? cart[id] = n : cart.remove(id);
      });

  Future<void> openCart() async {
    final order = await sheet<Map<String, dynamic>>(context, 'Thanh toán · $seatLabel', (_) => _Checkout(pos: this));
    if (order == null || !mounted) return;
    setState(() {
      cart.clear();
      seat = null;
    });
    sheet(context, 'Thanh toán thành công', (_) => Receipt(order));
  }

  @override
  Widget build(BuildContext context) => seat == null ? _seatPicker() : _menu();

  Widget _seatPicker() {
    return Screen(title: 'Bán hàng', eyebrow: 'Bước 1 · chọn bàn', desc: 'Khách ngồi bàn nào? Chọn bàn trước rồi mới chọn món. Dấu • là bàn vừa có đơn.', children: [
      group([
        CupertinoListTile(
          leading: iconTile(CupertinoIcons.bag_fill, C.caramel),
          title: const Text('Mang đi', style: TextStyle(fontWeight: FontWeight.w700)),
          subtitle: const Text('Khách không ngồi tại quán'),
          trailing: const CupertinoListTileChevron(),
          onTap: () => setState(() => seat = ''),
        ),
      ]),
      Loader(
        load: () => Api.I.get('tables'),
        builder: (r) {
          final tables = rows(r['items']).where((t) => i(t['is_active']) == 1).toList();
          if (tables.isEmpty) return const Empty('Chưa có bàn. Leader hoặc chủ quán thêm bàn trên web.');
          bool busy(Map t) => t['last_order_at'] != null && DateTime.now().difference(DateTime.parse('${t['last_order_at']}')).inMinutes < 60;
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final area in {for (final t in tables) '${t['area']}'}) ...[
              Padding(padding: const EdgeInsets.fromLTRB(4, 6, 0, 8), child: Eyebrow(area, color: C.coffee)),
              GridView.count(
                crossAxisCount: 3,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 10,
                crossAxisSpacing: 10,
                childAspectRatio: 1.15,
                children: [
                  for (final t in tables.where((t) => t['area'] == area))
                    GestureDetector(
                      onTap: () => setState(() => seat = '${t['name']}'),
                      child: Panel(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            Expanded(child: Text('${t['name']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: C.text))),
                            if (busy(t)) Container(width: 8, height: 8, decoration: const BoxDecoration(color: C.orange, shape: BoxShape.circle)),
                          ]),
                          Text('${t['seats']} ghế', style: const TextStyle(fontSize: 12, color: C.muted)),
                        ]),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 8),
            ],
          ]);
        },
      ),
    ]);
  }

  Widget _menu() {
    return Screen(
      title: seatLabel,
      eyebrow: 'Bước 2 · chọn món',
      trailing: CupertinoButton(padding: EdgeInsets.zero, onPressed: () => setState(() => seat = null), child: const Text('Đổi bàn')),
      bottom: count == 0 ? null : _CartBar(count: count, total: subtotal, onTap: openCart),
      children: [
        CupertinoSearchTextField(placeholder: 'Tìm món...', onChanged: (v) => setState(() => search = v.toLowerCase())),
        const SizedBox(height: 12),
        Loader(
          load: () => Api.I.get('menu'),
          builder: (r) {
            menu = rows(r['items']).where((m) => i(m['is_active']) == 1).toList();
            final cats = rows(r['categories']);
            final shown = menu.where((m) => (category == 0 || i(m['category_id']) == category) && '${m['name']}'.toLowerCase().contains(search)).toList();
            return Column(children: [
              SizedBox(
                height: 38,
                child: ListView(scrollDirection: Axis.horizontal, children: [
                  _Pill('Tất cả', category == 0, () => setState(() => category = 0)),
                  for (final c in cats) _Pill('${c['name']}', category == i(c['id']), () => setState(() => category = i(c['id']))),
                ]),
              ),
              const SizedBox(height: 12),
              if (shown.isEmpty) const Empty('Không tìm thấy món phù hợp', icon: CupertinoIcons.search),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                childAspectRatio: .8,
                children: [for (final (k, m) in shown.indexed) _Product(m, k, cart[i(m['id'])] ?? 0, () => add(i(m['id']), 1))],
              ),
            ]);
          },
        ),
      ],
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill(this.text, this.on, this.onTap);
  final String text;
  final bool on;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(right: 8),
        child: CupertinoButton(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          minimumSize: const Size(0, 36),
          color: on ? C.brown : C.card,
          borderRadius: BorderRadius.circular(99),
          onPressed: onTap,
          child: Text(text, style: TextStyle(color: on ? C.card : C.text, fontSize: 14, fontWeight: FontWeight.w600)),
        ),
      );
}

/// The web's product card: coloured circle with the item's emoji.
class _Product extends StatelessWidget {
  const _Product(this.m, this.index, this.inCart, this.onAdd);
  final Map<String, dynamic> m;
  final int index, inCart;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onAdd,
      child: Panel(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Stack(children: [
            Container(
              height: 86,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: C.soft[index % C.soft.length], borderRadius: BorderRadius.circular(16)),
              child: Text('${m['icon'] ?? '☕'}', style: const TextStyle(fontSize: 40)),
            ),
            if (inCart > 0) Positioned(right: 6, top: 6, child: Tag('$inCart', color: C.brown)),
          ]),
          const SizedBox(height: 8),
          Text('${m['category_name'] ?? 'Đồ uống'}', style: const TextStyle(fontSize: 11, color: C.muted)),
          Text('${m['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, color: C.text)),
          const Spacer(),
          Row(children: [
            Expanded(child: Text(money(m['price']), style: const TextStyle(fontWeight: FontWeight.w800, color: C.coffee))),
            const Icon(CupertinoIcons.plus_circle_fill, color: C.brown),
          ]),
        ]),
      ),
    );
  }
}

class _CartBar extends StatelessWidget {
  const _CartBar({required this.count, required this.total, required this.onTap});
  final int count;
  final double total;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    const white = TextStyle(color: C.card, fontWeight: FontWeight.w700);
    return CupertinoButton(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
      color: C.brown,
      borderRadius: BorderRadius.circular(99),
      onPressed: onTap,
      child: Row(children: [
        const Icon(CupertinoIcons.bag_fill, color: C.card),
        const SizedBox(width: 8),
        Text('$count món', style: white),
        const Spacer(),
        Text(money(total), style: white.copyWith(fontSize: 17)),
        const Icon(CupertinoIcons.chevron_right, color: C.card, size: 18),
      ]),
    );
  }
}

/// Cart + discount + payment. Pops with the created order.
class _Checkout extends StatefulWidget {
  const _Checkout({required this.pos});
  final _PosScreenState pos;
  @override
  State<_Checkout> createState() => _CheckoutState();
}

class _CheckoutState extends State<_Checkout> {
  final note = TextEditingController();
  String method = 'cash', reason = '';
  int percent = 0, bank = 1;
  double cash = 0;
  bool busy = false;

  _PosScreenState get pos => widget.pos;
  double get discount => (pos.subtotal * percent / 100).roundToDouble();
  double get total => pos.subtotal - discount;

  void change(int id, int delta) {
    pos.add(id, delta);
    setState(() {});
    if (pos.count == 0) Navigator.pop(context);
  }

  Future<void> pay() async {
    setState(() => busy = true);
    // Checkout key (PAY-05): the server answers a repeated key with the first invoice instead of charging twice.
    final rnd = Random.secure();
    final requestId = List.generate(16, (_) => rnd.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
    final r = await run(context, () => Api.I.post('checkout', {
          'request_id': requestId,
          'cart': [for (final e in pos.cart.entries) {'id': e.key, 'qty': e.value}],
          'payment_method': method,
          'bank': bank,
          'order_type': pos.seat!.isEmpty ? 'take_away' : 'dine_in',
          'table_label': pos.seat,
          'discount_percent': percent,
          'discount_reason': percent > 0 ? reason : '',
          'cash_received': method == 'cash' && cash > 0 ? cash : null,
          'note': note.text,
        }), 'Thanh toán thành công');
    if (!mounted) return;
    setState(() => busy = false);
    if (r != null) Navigator.pop(context, Map<String, dynamic>.from(r['order'] as Map));
  }

  @override
  Widget build(BuildContext context) {
    final s = AppState.I.settings;
    final lines = pos.menu.where((m) => pos.cart.containsKey(i(m['id'])));
    final cashOptions = {total, 50000.0, 100000.0, 200000.0, 500000.0}.where((v) => v >= total);
    final hasBank2 = '${s['bank2_bin'] ?? ''}'.isNotEmpty && '${s['bank2_account'] ?? ''}'.isNotEmpty;
    final p = bank == 2 ? 'bank2_' : 'bank_';
    final qr = '${s['${p}bin'] ?? ''}'.isEmpty || '${s['${p}account'] ?? ''}'.isEmpty
        ? null
        : 'https://img.vietqr.io/image/${s['${p}bin']}-${s['${p}account']}-compact2.png?amount=${total.round()}'
            '&addInfo=${Uri.encodeComponent('${s['store_name']} ${pos.seatLabel}')}&accountName=${Uri.encodeComponent('${s['${p}holder']}')}';

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      group([
        for (final m in lines)
          CupertinoListTile(
            leading: Text('${m['icon'] ?? '☕'}', style: const TextStyle(fontSize: 24)),
            title: Text('${m['name']}'),
            subtitle: Text(money(d(m['price']) * pos.cart[i(m['id'])]!)),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              CupertinoButton(padding: EdgeInsets.zero, onPressed: () => change(i(m['id']), -1), child: const Icon(CupertinoIcons.minus_circle)),
              Text('${pos.cart[i(m['id'])]}', style: const TextStyle(fontWeight: FontWeight.w700)),
              CupertinoButton(padding: EdgeInsets.zero, onPressed: () => change(i(m['id']), 1), child: const Icon(CupertinoIcons.plus_circle)),
            ]),
          ),
      ]),
      const Eyebrow('Giảm giá', color: C.muted),
      const SizedBox(height: 8),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final v in [0, 10, 20, 30, 50, 100]) _Pill(v == 0 ? 'Không' : '$v%', percent == v, () => setState(() => percent = v)),
      ]),
      if (percent > 0) ...[
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [for (final r in discountReasons) _Pill(r, reason == r, () => setState(() => reason = r))]),
        Padding(padding: const EdgeInsets.only(top: 6), child: Text('Giảm ${money(discount)} · bill sẽ có trong báo cáo ca', style: const TextStyle(color: C.muted, fontSize: 12))),
      ],
      const SizedBox(height: 14),
      group([field('Ghi chú', note, hint: 'Ít đá, không đường…')]),
      segmented(method, payLabel, (v) => setState(() => method = v)),
      const SizedBox(height: 14),
      if (method == 'cash' && total > 0)
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final v in cashOptions)
            _Pill(v == total ? 'Đủ tiền' : money(v), cash == v, () => setState(() => cash = cash == v ? 0 : v)),
        ]),
      if (method == 'cash' && cash > 0) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Tiền thối: ${money(cash - total)}', style: const TextStyle(color: C.green, fontWeight: FontWeight.w700))),
      if (method == 'transfer') ...[
        if (hasBank2) ...[segmented(bank, {1: '${s['bank_name'] ?? 'Ngân hàng 1'}', 2: '${s['bank2_name'] ?? 'Ngân hàng 2'}'}, (v) => setState(() => bank = v)), const SizedBox(height: 10)],
        Panel(child: qr == null ? const Text('Chưa cấu hình tài khoản ngân hàng (Cài đặt trên web).', style: TextStyle(color: C.muted)) : Image.network(qr, height: 240)),
      ],
      const SizedBox(height: 16),
      Row(children: [
        const Expanded(child: Text('Tổng cộng', style: TextStyle(fontSize: 16, color: C.muted))),
        Text(money(total), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: C.text)),
      ]),
      const SizedBox(height: 12),
      Btn(
        busy ? 'Đang tạo hóa đơn…' : percent > 0 && reason.isEmpty ? 'Chọn lý do giảm giá' : 'Xác nhận ${money(total)}',
        onPressed: busy || (percent > 0 && reason.isEmpty) ? null : pay,
      ),
    ]);
  }
}
