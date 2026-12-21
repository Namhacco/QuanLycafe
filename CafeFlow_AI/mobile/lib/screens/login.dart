import 'package:cupertino_ui/cupertino_ui.dart';

import '../api.dart';
import '../core.dart';

/// Same layout as the web login: dark coffee artwork on top, form below.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final username = TextEditingController();
  final password = TextEditingController();
  final server = TextEditingController(text: Api.I.baseUrl);
  bool busy = false, showServer = false;
  String error = '';

  Future<void> login() async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await Api.I.saveUrl(server.text);
      await Api.I.login(username.text.trim(), password.text);
      await AppState.I.loadMe(); // switches to the tabs
    } catch (e) {
      if (mounted) {
        setState(() {
          busy = false;
          error = '$e';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    const white = Color(0xFFFFFFFF);
    return CupertinoPageScaffold(
      backgroundColor: C.bg,
      child: ListView(padding: EdgeInsets.zero, children: [
        Container(
          padding: EdgeInsets.fromLTRB(28, MediaQuery.paddingOf(context).top + 36, 28, 36),
          decoration: const BoxDecoration(gradient: LinearGradient(colors: [Color(0xFF2B1B13), C.brown], begin: Alignment.topLeft, end: Alignment.bottomRight)),
          child: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              ClipRRect(borderRadius: BorderRadius.all(Radius.circular(10)), child: Image(image: AssetImage('assets/icons/app_icon.png'), width: 40, height: 40)),
              SizedBox(width: 10),
              Text('CafeFlow AI', style: TextStyle(color: white, fontSize: 20, fontWeight: FontWeight.w800)),
            ]),
            SizedBox(height: 32),
            Text('Every cup,', style: TextStyle(color: white, fontSize: 34, fontWeight: FontWeight.w700)),
            Text('a better flow.', style: TextStyle(color: C.caramel, fontSize: 34, fontStyle: FontStyle.italic, fontWeight: FontWeight.w700)),
            SizedBox(height: 10),
            Text('Quản lý bán hàng, nguyên liệu và hiệu suất quán — dùng chung dữ liệu với bản web.', style: TextStyle(color: Color(0xCCFFFFFF))),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Eyebrow('Chào mừng trở lại'),
            const SizedBox(height: 4),
            const Text('Đăng nhập vào CafeFlow.', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: C.text)),
            const Text('Mỗi nhân viên dùng tài khoản riêng do quản trị viên cấp.', style: TextStyle(color: C.muted)),
            const SizedBox(height: 16),
            group([
              field('Tài khoản', username, hint: 'vd: thungan01'),
              field('Mật khẩu', password, secret: true),
            ]),
            if (showServer)
              group([field('Máy chủ', server)], footer: 'Android Emulator: 10.0.2.2 · Điện thoại thật: IP trong mạng LAN của máy chạy XAMPP.'),
            if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(error, style: const TextStyle(color: C.red))),
            Btn(busy ? 'Đang đăng nhập…' : 'Đăng nhập', onPressed: busy ? null : login),
            Center(
              child: CupertinoButton(
                onPressed: () => setState(() => showServer = !showServer),
                child: const Text('Địa chỉ máy chủ', style: TextStyle(fontSize: 14)),
              ),
            ),
          ]),
        ),
      ]),
    );
  }
}
