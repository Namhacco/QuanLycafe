import 'dart:async';

// Shared state, formatting and small widgets used by every screen.
import 'dart:math' as math;

import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:intl/intl.dart';

import 'api.dart';

/// Coffee palette of the web app.
class C {
  static const bg = Color(0xFFFAF6EF);
  static const card = Color(0xFFFFFFFF);
  static const brown = Color(0xFF6B3A1F);
  static const coffee = Color(0xFF92532E);
  static const caramel = Color(0xFFC9833A);
  static const cream = Color(0xFFEFE5D8);
  static const text = Color(0xFF32251C);
  static const muted = Color(0xFF8A7564);
  static const line = Color(0xFFEEE5D9);
  static const green = Color(0xFF2E7D4F);
  static const red = Color(0xFFC0392B);
  static const orange = Color(0xFFB86E1C);
  static const soft = [Color(0xFFF3E1CB), Color(0xFFE2EAD9), Color(0xFFF4DADA), Color(0xFFDCE7F0), Color(0xFFEDE3F3)];
}

/// Logged-in user + store settings. `changed()` makes every screen reload its data.
class AppState extends ChangeNotifier {
  static final I = AppState();
  Map<String, dynamic>? user;
  Map<String, dynamic> settings = {};
  int revision = 0;

  String get role => '${user?['role'] ?? ''}';
  String get name => '${user?['full_name'] ?? ''}';
  // admin = Chủ quán (everything), manager = Leader (whole store, no secrets), cashier = Thu ngân, staff = Nhân viên.
  bool get isCashier => !isLead; // sees only own data
  bool get isStaff => role == 'staff'; // menu, schedule, own hours and pay only
  bool get isLead => role == 'admin' || role == 'manager';
  bool get isAdmin => role == 'admin';

  Future<void> loadMe() async {
    final r = await Api.I.get('me');
    user = Map<String, dynamic>.from(r['user'] as Map);
    settings = Map<String, dynamic>.from(r['settings'] as Map);
    notifyListeners();
  }

  void changed() {
    revision++;
    notifyListeners();
  }

  Future<void> logout() async {
    await Api.I.logout();
    user = null;
    notifyListeners();
  }
}

// ---------- Formatting ----------
final _num = NumberFormat('#,##0.###', 'vi_VN');
String money(Object? v) => '${_num.format(d(v).round())} ₫';
String qty(Object? v) => _num.format(d(v));
String isoDay(DateTime t) => DateFormat('yyyy-MM-dd').format(t);
String hm(Object? s) => '$s'.length >= 16 ? '$s'.substring(11, 16) : '$s';
const roleLabel = {'admin': 'Chủ quán', 'manager': 'Leader', 'cashier': 'Thu ngân', 'staff': 'Nhân viên'};
String thisMonth() => DateFormat('yyyy-MM').format(DateTime.now());
const payLabel = {'cash': 'Tiền mặt', 'transfer': 'Chuyển khoản', 'sandbox': 'Demo'};

// ---------- Layout ----------
/// iOS large-title page with pull-to-refresh. `eyebrow` + `desc` = the web's page title block.
class Screen extends StatelessWidget {
  const Screen({super.key, required this.title, this.eyebrow, this.desc, this.trailing, this.bottom, required this.children});
  final String title;
  final String? eyebrow, desc;
  final Widget? trailing, bottom;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return CupertinoPageScaffold(
      backgroundColor: C.bg,
      child: Stack(children: [
        CustomScrollView(slivers: [
          CupertinoSliverNavigationBar(largeTitle: Text(title), trailing: trailing, backgroundColor: C.bg.withValues(alpha: .92), border: null),
          CupertinoSliverRefreshControl(onRefresh: () async => AppState.I.changed()),
          SliverSafeArea(
            top: false,
            sliver: SliverPadding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, bottom == null ? 24 : 96),
              sliver: SliverList.list(children: [
                if (eyebrow != null) Eyebrow(eyebrow!),
                if (desc != null) Padding(padding: const EdgeInsets.only(top: 4, bottom: 14), child: Text(desc!, style: const TextStyle(color: C.muted, fontSize: 14))),
                if (eyebrow != null && desc == null) const SizedBox(height: 12),
                ...children,
              ]),
            ),
          ),
        ]),
        if (bottom != null) Positioned(left: 16, right: 16, bottom: 12, child: SafeArea(top: false, child: bottom!)),
      ]),
    );
  }
}

class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {super.key, this.color = C.caramel});
  final String text;
  final Color color;
  @override
  Widget build(BuildContext context) =>
      Text(text.toUpperCase(), style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1.3));
}

/// White rounded card (the web's `.panel`).
class Panel extends StatelessWidget {
  const Panel({super.key, this.title, this.trailing, required this.child});
  final String? title;
  final Widget? trailing;
  final Widget child;
  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: C.card,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: C.line),
        boxShadow: const [BoxShadow(color: Color(0x0F3C251A), blurRadius: 18, offset: Offset(0, 6))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (title != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Row(children: [
              Expanded(child: Text(title!, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: C.text))),
              ?trailing,
            ]),
          ),
        child,
      ]),
    );
  }
}

/// The web's `.stat-card`.
class Stat extends StatelessWidget {
  const Stat(this.label, this.value, this.icon, {super.key, this.hint = ''});
  final String label, value, hint;
  final IconData icon;
  @override
  Widget build(BuildContext context) {
    return Panel(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(label, style: const TextStyle(color: C.muted, fontSize: 12, fontWeight: FontWeight.w600))),
          Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(color: C.cream, borderRadius: BorderRadius.circular(10)),
            child: Icon(icon, size: 16, color: C.coffee),
          ),
        ]),
        const SizedBox(height: 10),
        FittedBox(child: Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: C.text))),
        if (hint.isNotEmpty) Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted, fontSize: 11)),
      ]),
    );
  }
}

/// Two-column grid of equal cards.
Widget grid(List<Widget> items) => Column(children: [
      for (var k = 0; k < items.length; k += 2)
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: items[k]),
          const SizedBox(width: 12),
          Expanded(child: k + 1 < items.length ? items[k + 1] : const SizedBox()),
        ]),
    ]);

/// Coloured pill (the web's `.status`).
class Tag extends StatelessWidget {
  const Tag(this.text, {super.key, this.color = C.muted});
  final String text;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
        decoration: BoxDecoration(color: color.withValues(alpha: .12), borderRadius: BorderRadius.circular(99)),
        child: Text(text, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w700)),
      );
}

class Empty extends StatelessWidget {
  const Empty(this.text, {super.key, this.icon = CupertinoIcons.doc_text});
  final String text;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 24),
        child: Column(children: [Icon(icon, size: 30, color: C.muted), const SizedBox(height: 6), Text(text, textAlign: TextAlign.center, style: const TextStyle(color: C.muted))]),
      );
}

/// Simple bar chart: label → value.
class Bars extends StatelessWidget {
  const Bars(this.data, {super.key});
  final List<(String, double)> data;
  @override
  Widget build(BuildContext context) {
    if (data.isEmpty) return const Empty('Chưa có số liệu', icon: CupertinoIcons.chart_bar);
    final top = data.map((e) => e.$2).reduce(math.max);
    return SizedBox(
      height: 150,
      child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        for (final (label, v) in data)
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 3),
              child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                Container(
                  height: math.max(3, 120 * v / (top == 0 ? 1 : top)),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(6),
                    gradient: const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [C.caramel, C.coffee]),
                  ),
                ),
                const SizedBox(height: 4),
                Text(label, maxLines: 1, style: const TextStyle(fontSize: 10, color: C.muted)),
              ]),
            ),
          ),
      ]),
    );
  }
}

/// Loads data, shows a spinner / error, and reloads whenever `AppState.changed()` is called.
class Loader extends StatefulWidget {
  const Loader({super.key, required this.load, required this.builder, this.every});
  final Duration? every; // reload in the background (real time), keeping the old data on screen
  final Future<dynamic> Function() load;
  final Widget Function(dynamic data) builder;
  @override
  State<Loader> createState() => _LoaderState();
}

class _LoaderState extends State<Loader> {
  late Future<dynamic> future = widget.load();
  int revision = AppState.I.revision;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    if (widget.every != null) timer = Timer.periodic(widget.every!, (_) => setState(() => future = widget.load()));
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: AppState.I,
      builder: (context, _) {
        if (revision != AppState.I.revision) {
          revision = AppState.I.revision;
          future = widget.load();
        }
        return FutureBuilder(
          future: future,
          builder: (context, s) {
            if (s.hasError) {
              return Panel(child: Column(children: [
                const Icon(CupertinoIcons.exclamationmark_triangle, color: C.red),
                const SizedBox(height: 6),
                Text('${s.error}', textAlign: TextAlign.center),
                CupertinoButton(onPressed: AppState.I.changed, child: const Text('Thử lại')),
              ]));
            }
            if (!s.hasData) return const Padding(padding: EdgeInsets.all(40), child: CupertinoActivityIndicator());
            return widget.builder(s.data);
          },
        );
      },
    );
  }
}

// ---------- iOS controls ----------
/// Inset grouped list (iOS Settings style).
Widget group(List<Widget> children, {String? header, String? footer}) => CupertinoListSection.insetGrouped(
      margin: const EdgeInsets.only(bottom: 14),
      backgroundColor: C.bg,
      header: header == null ? null : Text(header.toUpperCase(), style: const TextStyle(fontSize: 12, color: C.muted)),
      footer: footer == null ? null : Text(footer, style: const TextStyle(fontSize: 12, color: C.muted)),
      children: children.isEmpty ? [const Empty('Chưa có dữ liệu')] : children,
    );

/// Text field row inside a group: label left, input right.
Widget field(String label, TextEditingController c, {String hint = '', bool number = false, bool secret = false}) => CupertinoTextFormFieldRow(
      prefix: Text(label),
      controller: c,
      placeholder: hint,
      textAlign: TextAlign.end,
      obscureText: secret,
      keyboardType: number ? const TextInputType.numberWithOptions(decimal: true) : null,
    );

Widget segmented<T extends Object>(T value, Map<T, String> options, ValueChanged<T> onChanged) => SizedBox(
      width: double.infinity,
      child: CupertinoSlidingSegmentedControl<T>(
        groupValue: value,
        children: {for (final e in options.entries) e.key: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(e.value, style: const TextStyle(fontSize: 13)))},
        onValueChanged: (v) => v == null ? null : onChanged(v),
      ),
    );

/// Full-width button (the web's btn-primary / btn-outline / btn-danger).
class Btn extends StatelessWidget {
  const Btn(this.text, {super.key, this.onPressed, this.outline = false, this.danger = false});
  final String text;
  final VoidCallback? onPressed;
  final bool outline, danger;
  @override
  Widget build(BuildContext context) {
    final color = danger ? C.red : C.brown;
    return SizedBox(
      width: double.infinity,
      child: CupertinoButton(
        color: outline ? color.withValues(alpha: .1) : color,
        borderRadius: BorderRadius.circular(14),
        onPressed: onPressed,
        child: Text(text, style: TextStyle(color: outline ? color : C.card, fontWeight: FontWeight.w700)),
      ),
    );
  }
}

/// Coloured square icon (iOS Settings).
Widget iconTile(IconData icon, Color color) => Container(
      width: 30,
      height: 30,
      decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(8)),
      child: Icon(icon, size: 18, color: C.card),
    );

void push(BuildContext context, Widget page) => Navigator.of(context).push(CupertinoPageRoute(builder: (_) => page));

// ---------- Dialogs, sheets, toasts ----------
Future<bool> confirm(BuildContext context, String title, {String? message, String ok = 'Đồng ý', bool danger = false}) async {
  final r = await showCupertinoDialog<bool>(
    context: context,
    builder: (c) => CupertinoAlertDialog(
      title: Text(title),
      content: message == null ? null : Text(message),
      actions: [
        CupertinoDialogAction(onPressed: () => Navigator.pop(c, false), child: const Text('Hủy')),
        CupertinoDialogAction(isDestructiveAction: danger, isDefaultAction: !danger, onPressed: () => Navigator.pop(c, true), child: Text(ok)),
      ],
    ),
  );
  return r ?? false;
}

/// Alert with one text field. Returns null when cancelled.
Future<String?> prompt(BuildContext context, String title, {String? message, String hint = '', bool number = false, String initial = ''}) {
  final t = TextEditingController(text: initial);
  return showCupertinoDialog<String>(
    context: context,
    builder: (c) => CupertinoAlertDialog(
      title: Text(title),
      content: Column(children: [
        if (message != null) Text(message),
        const SizedBox(height: 10),
        CupertinoTextField(controller: t, placeholder: hint, autofocus: true, keyboardType: number ? const TextInputType.numberWithOptions(decimal: true) : null),
      ]),
      actions: [
        CupertinoDialogAction(onPressed: () => Navigator.pop(c), child: const Text('Hủy')),
        CupertinoDialogAction(isDefaultAction: true, onPressed: () => Navigator.pop(c, t.text.trim()), child: const Text('Xong')),
      ],
    ),
  );
}

/// iOS sheet sliding up from the bottom.
Future<T?> sheet<T>(BuildContext context, String title, WidgetBuilder body) {
  return showCupertinoModalPopup<T>(
    context: context,
    builder: (c) => Container(
      height: MediaQuery.sizeOf(c).height * .9,
      decoration: const BoxDecoration(color: C.bg, borderRadius: BorderRadius.vertical(top: Radius.circular(14))),
      child: Column(children: [
        Container(margin: const EdgeInsets.only(top: 6), width: 36, height: 5, decoration: BoxDecoration(color: C.line, borderRadius: BorderRadius.circular(3))),
        Row(children: [
          CupertinoButton(onPressed: () => Navigator.pop(c), child: const Icon(CupertinoIcons.xmark_circle_fill, color: C.muted)),
          Expanded(child: Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: C.text))),
          const SizedBox(width: 56),
        ]),
        Expanded(
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(16, 4, 16, 24 + MediaQuery.viewInsetsOf(c).bottom),
            child: body(c),
          ),
        ),
      ]),
    ),
  );
}

/// Small banner at the top of the screen.
void toast(BuildContext context, String message, {bool error = false}) {
  final top = MediaQuery.paddingOf(context).top + 8;
  final entry = OverlayEntry(
    builder: (_) => Positioned(
      top: top,
      left: 24,
      right: 24,
      child: DefaultTextStyle(
        style: const TextStyle(color: C.text, fontSize: 14, fontWeight: FontWeight.w600),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: C.card,
            borderRadius: BorderRadius.circular(99),
            boxShadow: const [BoxShadow(color: Color(0x333C251A), blurRadius: 20, offset: Offset(0, 8))],
          ),
          child: Row(children: [
            Icon(error ? CupertinoIcons.exclamationmark_circle_fill : CupertinoIcons.checkmark_circle_fill, color: error ? C.red : C.green),
            const SizedBox(width: 8),
            Expanded(child: Text(message)),
          ]),
        ),
      ),
    ),
  );
  Overlay.of(context, rootOverlay: true).insert(entry);
  Future.delayed(Duration(seconds: error ? 4 : 2), entry.remove);
}

/// Call the API, show a toast and reload every screen. Returns null on error.
Future<dynamic> run(BuildContext context, Future<dynamic> Function() call, [String? success]) async {
  try {
    final r = await call();
    if (context.mounted && success != null) toast(context, success);
    AppState.I.changed();
    return r ?? true;
  } catch (e) {
    if (context.mounted) toast(context, '$e', error: true);
    return null;
  }
}
