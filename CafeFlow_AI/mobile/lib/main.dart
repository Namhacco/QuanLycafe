import 'package:cupertino_ui/cupertino_ui.dart';

import 'api.dart';
import 'core.dart';
import 'screens/dashboard.dart';
import 'screens/inventory.dart';
import 'screens/login.dart';
import 'screens/more.dart';
import 'screens/orders.dart';
import 'screens/owner.dart';
import 'screens/pos.dart';
import 'screens/schedule.dart';
import 'screens/staff.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.I.load();
  // Token expired or account locked → back to the login screen.
  Api.I.onUnauthorized = () {
    AppState.I.user = null;
    AppState.I.changed();
  };
  if (Api.I.token != null) {
    try {
      await AppState.I.loadMe();
    } catch (_) {}
  }
  runApp(const CafeFlowApp());
}

class CafeFlowApp extends StatelessWidget {
  const CafeFlowApp({super.key});

  @override
  Widget build(BuildContext context) {
    return CupertinoApp(
      title: 'CafeFlow',
      debugShowCheckedModeBanner: false,
      theme: const CupertinoThemeData(brightness: Brightness.light, primaryColor: C.brown, scaffoldBackgroundColor: C.bg),
      home: ListenableBuilder(
        listenable: AppState.I,
        builder: (context, _) => AppState.I.user == null ? const LoginScreen() : const HomeTabs(),
      ),
    );
  }
}

/// Bottom tabs. Regular staff (Nhân viên) only get the schedule, their pay, attendance and the menu.
class HomeTabs extends StatelessWidget {
  const HomeTabs({super.key});

  static const _sell = [
    (CupertinoIcons.square_grid_2x2, 'Tổng quan', DashboardScreen()),
    (CupertinoIcons.cart, 'Bán hàng', PosScreen()),
    (CupertinoIcons.doc_text, 'Hóa đơn', OrdersScreen()),
    (CupertinoIcons.cube_box, 'Kho', InventoryScreen()),
    (CupertinoIcons.ellipsis_circle, 'Thêm', MoreScreen()),
  ];
  static const _staff = [
    (CupertinoIcons.calendar, 'Lịch làm', ScheduleScreen()),
    (CupertinoIcons.money_dollar_circle, 'Lương', PayrollScreen()),
    (CupertinoIcons.clock, 'Chấm công', AttendanceScreen()),
    (CupertinoIcons.square_list, 'Thực đơn', MenuScreen()),
    (CupertinoIcons.ellipsis_circle, 'Thêm', MoreScreen()),
  ];

  static const _owner = [
    (CupertinoIcons.money_dollar_circle, 'Tiền quán', OwnerScreen()),
    (CupertinoIcons.square_grid_2x2, 'Tổng quan', DashboardScreen()),
    (CupertinoIcons.cart, 'Bán hàng', PosScreen()),
    (CupertinoIcons.cube_box, 'Kho', InventoryScreen()),
    (CupertinoIcons.ellipsis_circle, 'Thêm', MoreScreen()),
  ];

  @override
  Widget build(BuildContext context) {
    final tabs = AppState.I.isStaff ? _staff : AppState.I.isAdmin ? _owner : _sell;
    return CupertinoTabScaffold(
      key: ValueKey(AppState.I.role),
      tabBar: CupertinoTabBar(
        activeColor: C.brown,
        backgroundColor: C.bg.withValues(alpha: .94),
        items: [for (final (icon, label, _) in tabs) BottomNavigationBarItem(icon: Icon(icon), label: label)],
      ),
      tabBuilder: (context, i) => CupertinoTabView(builder: (_) => tabs[i].$3),
    );
  }
}
