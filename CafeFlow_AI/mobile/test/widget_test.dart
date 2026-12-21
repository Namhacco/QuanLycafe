import 'package:cafeflow/main.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('shows the login screen when nobody is signed in', (tester) async {
    await tester.pumpWidget(const CafeFlowApp());
    expect(find.text('Đăng nhập vào CafeFlow.'), findsOneWidget);
    expect(find.text('Đăng nhập'), findsOneWidget);
  });
}
