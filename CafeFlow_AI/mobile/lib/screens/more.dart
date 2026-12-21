import 'package:cupertino_ui/cupertino_ui.dart';

import '../api.dart';
import '../core.dart';
import 'daily.dart';
import 'schedule.dart';
import 'staff.dart';
import 'supplies.dart';

/// "More" tab: the rest of the web sidebar, filtered by role.
class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppState.I;
    Widget link(IconData icon, Color color, String title, Widget page) => CupertinoListTile(
          leading: iconTile(icon, color),
          title: Text(title),
          trailing: const CupertinoListTileChevron(),
          onTap: () => push(context, page),
        );

    return Screen(title: 'Thêm', children: [
      group([
        CupertinoListTile(
          leadingSize: 44,
          leading: Avatar(app.name),
          title: Text(app.name, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text('${roleLabel[app.role]} · @${app.user?['username']}'),
        ),
      ]),
      if (!app.isStaff)
        group(header: 'Hôm nay', [
          link(CupertinoIcons.bell_fill, C.red, 'Thông báo', const AlertsScreen()),
          link(CupertinoIcons.doc_plaintext, const Color(0xFF5856D6), app.isLead ? 'Báo cáo ca & chi tiêu' : 'Chi tiêu trong ngày', const DailyScreen()),
        ]),
      group(header: 'Nhân viên', [
        link(CupertinoIcons.calendar, const Color(0xFF5856D6), app.isLead ? 'Lịch làm & duyệt đơn' : 'Lịch làm · xin off / đổi ca', const ScheduleScreen()),
        if (!app.isStaff) link(CupertinoIcons.clock_fill, const Color(0xFFFF9500), 'Chấm công', const AttendanceScreen()),
        if (!app.isStaff) link(CupertinoIcons.money_dollar_circle_fill, C.green, app.isLead ? 'Bảng lương' : 'Lương của tôi', const PayrollScreen()),
        if (app.isLead) link(CupertinoIcons.person_2_fill, const Color(0xFF007AFF), 'Tài khoản nhân viên', const TeamScreen()),
      ]),
      if (!app.isStaff)
        group(header: 'Cửa hàng', [
          link(CupertinoIcons.square_list, C.caramel, 'Thực đơn', const MenuScreen()),
          if (app.isLead) link(CupertinoIcons.chart_bar_alt_fill, const Color(0xFF34C759), 'Báo cáo', const ReportsScreen()),
          if (app.isLead) link(CupertinoIcons.arrow_right_arrow_left, const Color(0xFF5AC8FA), 'Biến động kho', const MovementsScreen()),
          if (app.isLead) link(CupertinoIcons.cart_fill, C.orange, 'Đặt nguyên vật liệu', const SuppliesScreen()),
          if (app.isLead) link(CupertinoIcons.drop_fill, C.coffee, 'Set up nguyên liệu', const PrepsScreen()),
          link(CupertinoIcons.sparkles, const Color(0xFFAF52DE), 'Trợ lý AI', const AssistantScreen()),
        ]),
      group(header: 'Cài đặt', footer: 'Máy chủ: ${Api.I.baseUrl}', [
        if (!app.isStaff) link(CupertinoIcons.house_fill, C.coffee, 'Thông tin quán', const StoreScreen()),
        CupertinoListTile(
          leading: iconTile(CupertinoIcons.lock_fill, const Color(0xFF8E8E93)),
          title: const Text('Đổi mật khẩu'),
          trailing: const CupertinoListTileChevron(),
          onTap: () => sheet(context, 'Đổi mật khẩu', (_) => const _PasswordForm()),
        ),
      ]),
      group([
        CupertinoListTile(
          title: const Center(child: Text('Đăng xuất', style: TextStyle(color: C.red))),
          onTap: () async {
            if (await confirm(context, 'Đăng xuất?', ok: 'Đăng xuất', danger: true)) await app.logout();
          },
        ),
      ]),
    ]);
  }
}

class Avatar extends StatelessWidget {
  const Avatar(this.name, {super.key});
  final String name;
  @override
  Widget build(BuildContext context) => Container(
        width: 44,
        height: 44,
        alignment: Alignment.center,
        decoration: const BoxDecoration(color: C.brown, shape: BoxShape.circle),
        child: Text(name.isEmpty ? '?' : name[0].toUpperCase(), style: const TextStyle(color: C.card, fontSize: 18, fontWeight: FontWeight.w800)),
      );
}

/// Menu: everyone sees it; managers can switch items on/off.
class MenuScreen extends StatelessWidget {
  const MenuScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final canEdit = !AppState.I.isCashier;
    return Screen(title: 'Thực đơn', eyebrow: 'Menu studio', desc: canEdit ? 'Bật/tắt để ngừng bán. Thêm món và công thức trên web.' : null, children: [
      Loader(
        load: () => Api.I.get('menu'),
        builder: (r) => group([
          for (final m in rows(r['items']))
            CupertinoListTile(
              leading: Text('${m['icon'] ?? '☕'}', style: const TextStyle(fontSize: 24)),
              title: Text('${m['name']}'),
              subtitle: Text('${m['category_name'] ?? 'Chưa phân loại'} · ${money(m['price'])}'),
              trailing: canEdit
                  ? CupertinoSwitch(
                      value: i(m['is_active']) == 1,
                      activeTrackColor: C.green,
                      onChanged: (on) => run(context, () => Api.I.post('menu_save', {...m, 'is_active': on})),
                    )
                  : Tag(i(m['is_active']) == 1 ? 'Đang bán' : 'Tạm ngưng', color: i(m['is_active']) == 1 ? C.green : C.muted),
            ),
        ]),
      ),
    ]);
  }
}

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});
  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  String preset = '7d';

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final from = preset == '7d' ? now.subtract(const Duration(days: 6)) : DateTime(now.year, now.month, preset == 'month' ? 1 : now.day);
    return Screen(title: 'Báo cáo', eyebrow: 'Performance insights', children: [
      segmented(preset, const {'today': 'Hôm nay', '7d': '7 ngày', 'month': 'Tháng này'}, (v) => setState(() => preset = v)),
      const SizedBox(height: 14),
      Loader(
        key: ValueKey(preset),
        load: () => Api.I.get('reports', {'from': isoDay(from), 'to': isoDay(now)}),
        builder: (r) {
          final days = rows(r['items']);
          double sum(String k) => days.fold(0, (s, x) => s + d(x[k]));
          return Column(children: [
            grid([
              Stat('Doanh thu', money(sum('revenue')), CupertinoIcons.money_dollar_circle),
              if (AppState.I.isAdmin) Stat('Lãi gộp ước tính', money(sum('gross_profit')), CupertinoIcons.graph_square),
              Stat('Số đơn', qty(sum('orders')), CupertinoIcons.doc_text),
              Stat('Đơn đã hủy', qty(r['cancelled']['orders']), CupertinoIcons.xmark_circle, hint: money(r['cancelled']['value'])),
            ]),
            Panel(title: 'Doanh thu theo ngày', child: Bars([for (final x in days.reversed) ('${x['day']}'.substring(8), d(x['revenue']))])),
            group(header: 'Món bán chạy', [
              for (final x in rows(r['top_items']))
                CupertinoListTile(title: Text('${x['item_name']}'), subtitle: Text(money(x['revenue'])), additionalInfo: Text('${qty(x['qty'])} ly')),
            ]),
            group(header: 'Phương thức thanh toán', [
              for (final x in rows(r['payments']))
                CupertinoListTile(title: Text(payLabel[x['payment_method']] ?? '${x['payment_method']}'), subtitle: Text('${x['orders']} đơn'), additionalInfo: Text(money(x['revenue']))),
            ]),
          ]);
        },
      ),
    ]);
  }
}

class MovementsScreen extends StatelessWidget {
  const MovementsScreen({super.key});
  static const types = {'sale': 'Bán hàng', 'restock': 'Nhập kho', 'adjust': 'Kiểm kê', 'cancel': 'Hoàn kho'};

  @override
  Widget build(BuildContext context) {
    return Screen(title: 'Biến động kho', eyebrow: 'Inventory audit', children: [
      Loader(
        load: () => Api.I.get('movements'),
        builder: (r) => group([
          for (final x in rows(r['items']).take(100))
            CupertinoListTile(
              title: Text('${x['ingredient_name']}'),
              subtitle: Text('${types[x['movement_type']]} · ${hm(x['created_at'])} ${'${x['created_at']}'.substring(0, 10)} · ${x['full_name']}'),
              additionalInfo: Text(
                '${d(x['change_qty']) > 0 ? '+' : ''}${qty(x['change_qty'])} ${x['unit']}',
                style: TextStyle(color: d(x['change_qty']) < 0 ? C.red : C.green, fontWeight: FontWeight.w700),
              ),
            ),
        ]),
      ),
    ]);
  }
}

class AssistantScreen extends StatefulWidget {
  const AssistantScreen({super.key});
  @override
  State<AssistantScreen> createState() => _AssistantScreenState();
}

class _AssistantScreenState extends State<AssistantScreen> {
  final input = TextEditingController();
  final messages = <(bool, String)>[(false, 'Xin chào! Hỏi mình về tình hình hôm nay, dự báo hết hàng, cần nhập gì, giờ cao điểm, món bán chậm, chi tiêu…')];
  bool busy = false;

  Future<void> ask(String q) async {
    if (q.trim().isEmpty || busy) return;
    input.clear();
    setState(() {
      busy = true;
      messages.add((true, q));
    });
    String reply;
    try {
      reply = '${(await Api.I.post('assistant', {'message': q}))['reply']}';
    } catch (e) {
      reply = 'Không thể truy vấn: $e';
    }
    if (mounted) {
      setState(() {
        busy = false;
        messages.add((false, reply));
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return CupertinoPageScaffold(
      backgroundColor: C.bg,
      navigationBar: const CupertinoNavigationBar(middle: Text('Trợ lý AI')),
      child: SafeArea(
        child: Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.all(16), children: [
              for (final (mine, text) in messages)
                Align(
                  alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    constraints: const BoxConstraints(maxWidth: 300),
                    decoration: BoxDecoration(color: mine ? C.brown : C.card, borderRadius: BorderRadius.circular(18)),
                    child: Text(text, style: TextStyle(color: mine ? C.card : C.text)),
                  ),
                ),
              if (busy) const Align(alignment: Alignment.centerLeft, child: CupertinoActivityIndicator()),
            ]),
          ),
          SizedBox(
            height: 40,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
              for (final s in ['Tình hình hôm nay?', 'Cần nhập hàng gì?', 'Dự báo doanh thu ngày mai?', 'Giờ cao điểm?', 'So sánh tuần này?', 'Món bán chậm?', 'Chi tiêu hôm nay?'])
                CupertinoButton(padding: const EdgeInsets.symmetric(horizontal: 8), onPressed: () => ask(s), child: Text(s, style: const TextStyle(fontSize: 14))),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 8),
            child: Row(children: [
              Expanded(child: CupertinoTextField(controller: input, placeholder: 'Nhập câu hỏi...', onSubmitted: ask, padding: const EdgeInsets.all(12))),
              CupertinoButton(onPressed: () => ask(input.text), child: const Icon(CupertinoIcons.arrow_up_circle_fill, size: 32)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Staff accounts (admin only): lock/unlock and create new ones.
class TeamScreen extends StatelessWidget {
  const TeamScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Screen(
      title: 'Nhân sự',
      eyebrow: 'People & access',
      desc: 'Tài khoản bị khóa sẽ bị đăng xuất khỏi web và app. Hình thức lương chỉnh ở Bảng lương.',
      trailing: CupertinoButton(padding: EdgeInsets.zero, onPressed: () => sheet(context, 'Tạo tài khoản', (_) => const _NewStaff()), child: const Icon(CupertinoIcons.add)),
      children: [
        Loader(
          load: () => Api.I.get('team'),
          builder: (r) => group([
            for (final u in rows(r['items']))
              CupertinoListTile(
                leadingSize: 44,
                leading: Avatar('${u['full_name']}'),
                title: Text('${u['full_name']}'),
                subtitle: Text('@${u['username']} · ${roleLabel[u['role']]} · ${u['pay_type'] == 'full' ? 'Full-time' : 'Part-time'}'),
                trailing: i(u['id']) == i(AppState.I.user?['id'])
                    ? const Tag('Bạn', color: C.green)
                    : u['role'] == 'admin' && !AppState.I.isAdmin
                    ? const Tag('Chủ quán', color: C.coffee)
                    : CupertinoSwitch(
                        value: i(u['is_active']) == 1,
                        activeTrackColor: C.green,
                        onChanged: (on) => run(context, () => Api.I.post('team_toggle', {'id': u['id'], 'is_active': on})),
                      ),
              ),
          ]),
        ),
      ],
    );
  }
}

class _NewStaff extends StatefulWidget {
  const _NewStaff();
  @override
  State<_NewStaff> createState() => _NewStaffState();
}

class _NewStaffState extends State<_NewStaff> {
  final username = TextEditingController(), name = TextEditingController(), password = TextEditingController();
  String role = 'staff';

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      group(footer: 'Mật khẩu ít nhất 10 ký tự.', [
        field('Tên đăng nhập', username, hint: 'vd: thungan01'),
        field('Họ tên', name),
        field('Mật khẩu', password, secret: true),
      ]),
      segmented(role, {'staff': 'Nhân viên', 'cashier': 'Thu ngân', 'manager': 'Leader', if (AppState.I.isAdmin) 'admin': 'Chủ quán'}, (v) => setState(() => role = v)),
      const SizedBox(height: 16),
      Btn('Tạo tài khoản', onPressed: () async {
        final ok = await run(context, () => Api.I.post('team_create', {'username': username.text.trim(), 'full_name': name.text.trim(), 'password': password.text, 'role': role}), 'Đã tạo tài khoản');
        if (ok != null && context.mounted) Navigator.pop(context);
      }),
    ]);
  }
}

/// Store info printed on receipts. Only the owner edits it or sees the bank account.
class StoreScreen extends StatefulWidget {
  const StoreScreen({super.key});
  @override
  State<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends State<StoreScreen> {
  static const labels = {
    'store_name': 'Tên quán', 'store_address': 'Địa chỉ', 'store_phone': 'Điện thoại', 'wifi_password': 'Wi-Fi', 'receipt_footer': 'Lời chào',
    'bank_name': 'Ngân hàng 1', 'bank_bin': 'Mã BIN', 'bank_account': 'Số tài khoản', 'bank_holder': 'Chủ tài khoản',
    'bank2_name': 'Ngân hàng 2', 'bank2_bin': 'Mã BIN (NH 2)', 'bank2_account': 'Số TK (NH 2)', 'bank2_holder': 'Chủ TK (NH 2)',
    'opening_cash': 'Tiền két đầu ca', 'reserve_fund': 'Quỹ dự phòng', 'late_step_minutes': 'Phạt trễ: mỗi (phút)', 'late_step_amount': 'Phạt trễ: trừ (₫)',
  };
  late final values = {for (final k in labels.keys) k: TextEditingController(text: '${AppState.I.settings[k] ?? ''}')};

  @override
  Widget build(BuildContext context) {
    final canEdit = AppState.I.isAdmin;
    return Screen(title: 'Thông tin quán', children: [
      group([
        for (final e in labels.entries.where((e) => canEdit || !(e.key.startsWith('bank') || e.key == 'opening_cash' || e.key == 'reserve_fund' || e.key.startsWith('late_'))))
          canEdit ? field(e.value, values[e.key]!) : CupertinoListTile(title: Text(e.value), additionalInfo: Text(values[e.key]!.text)),
      ], footer: 'In trên hóa đơn. Mã BIN + số tài khoản dùng để tạo mã VietQR.'),
      if (canEdit)
        Btn('Lưu thay đổi', onPressed: () async {
          final r = await run(context, () => Api.I.post('settings_save', {for (final e in values.entries) e.key: e.value.text.trim()}), 'Đã lưu cài đặt');
          if (r != null) await AppState.I.loadMe();
        }),
    ]);
  }
}

class _PasswordForm extends StatefulWidget {
  const _PasswordForm();
  @override
  State<_PasswordForm> createState() => _PasswordFormState();
}

class _PasswordFormState extends State<_PasswordForm> {
  final old = TextEditingController(), next = TextEditingController(), again = TextEditingController();

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      group(footer: 'Mật khẩu mới cần ít nhất 10 ký tự.', [
        field('Hiện tại', old, secret: true),
        field('Mới', next, secret: true),
        field('Nhập lại', again, secret: true),
      ]),
      Btn('Đổi mật khẩu', onPressed: () async {
        if (next.text != again.text) return toast(context, 'Mật khẩu nhập lại không khớp.', error: true);
        final ok = await run(context, () => Api.I.post('password_change', {'old_password': old.text, 'new_password': next.text}), 'Đã đổi mật khẩu');
        if (ok != null && context.mounted) Navigator.pop(context);
      }),
    ]);
  }
}
