# CafeFlow AI — HUTECH MAN104

**Đề tài:** Xây dựng phần mềm bán hàng và quản lý nguyên liệu quán cà phê tích hợp Chatbot AI.

## Kiến trúc / trạng thái

Bản **MVP chuyển đổi nghiệp vụ** từ dự án mẫu `webbanhang(3).zip` (PHP/MySQL, quản lý sự kiện sinh viên). Vì miền dữ liệu sự kiện khác hoàn toàn quán cà phê, mã ứng dụng vận hành mới được tổ chức độc lập; **không sử dụng bảng vé, sự kiện, check-in**. Không sửa hay xóa dữ liệu của hệ thống sự kiện gốc. Giữ PHP + MySQL, chạy trên XAMPP.

- Đăng nhập theo vai trò **admin / manager / cashier** (mật khẩu hash, session, CSRF).
- Dashboard doanh thu hôm nay, số hóa đơn, số món, tồn kho thấp.
- POS chọn nhiều món, thanh toán tiền mặt / chuyển khoản xác nhận thủ công / sandbox.
- Lưu hóa đơn + chi tiết + **xuất nguyên liệu theo định lượng trong một giao dịch MySQL**; không đủ kho thì rollback, không tạo hóa đơn.
- Quản lý thực đơn và công thức; quản lý nguyên liệu, nhập kho, nhật ký biến động.
- Báo cáo theo ngày: doanh thu, giá vốn theo công thức, lãi gộp **ước tính**.
- Chatbot **demo nội bộ miễn phí** trả lời từ dữ liệu thật trong DB (không gọi API AI).
- Giao diện dùng chung layout, thành phần nút/bảng/form, responsive.

## Cài trên Windows/XAMPP

1. Copy thư mục `CafeFlow_AI` vào `C:\xampp\htdocs\CafeFlow_AI` (thư mục chứa `index.php`).
2. Bật **Apache** và **MySQL** trong XAMPP.
3. Mở phpMyAdmin, import lần lượt `database/schema.sql`, sau đó `database/demo_seed.sql` để có 3 món demo và công thức.
4. Copy `.env.example` thành `.env`, đổi DB_USER/DB_PASSWORD nếu XAMPP cấu hình khác.
5. Tạo admin bằng CLI XAMPP, thay **StrongPassword123** bằng mật khẩu tự chọn:

   ```bat
   cd C:\xampp\htdocs\CafeFlow_AI
   C:\xampp\php\php.exe scripts\create_admin.php admin StrongPassword123 "Quản trị viên"
   ```

6. Mở `http://localhost/CafeFlow_AI/`, đăng nhập admin. Tạo tài khoản manager/cashier tại **Nhân sự**.
7. Kiểm tra cấu hình (CLI): `C:\xampp\php\php.exe scripts\smoke.php`.

**Không import schema mới vào database `my_store` của dự án sự kiện**, tránh làm hỏng dữ liệu cũ. Database mới là `cafeflow_ai`.

## Quy trình demo xuyên suốt

1. Admin đăng nhập → **Nguyên liệu** xem tồn kho demo.
2. **Thực đơn** → **Định lượng** kiểm tra mỗi món có đủ nguyên liệu.
3. **Bán hàng POS** → thêm 2 ly → chọn **mô phỏng (sandbox)** → thanh toán.
4. Mở **Hóa đơn** để xem tổng tiền; quay lại **Nguyên liệu** để kiểm tra số lượng đã giảm đúng.
5. **Báo cáo** xem doanh thu và lãi gộp trong ngày.
6. **Trợ lý AI** hỏi “Doanh thu hôm nay?” và “Nguyên liệu sắp hết?”.
7. Tại POS bán vượt tồn kho → hệ thống thông báo lỗi và **không ghi đơn hàng**.

## Cấu trúc clean

```
CafeFlow_AI/
  index.php                 # Router và xử lý HTTP
  app/bootstrap.php         # Session, CSRF, tiện ích chung
  app/Database.php          # Kết nối PDO MySQL
  app/Auth.php              # Xác thực/phân quyền
  app/CafeService.php       # Giao dịch nghiệp vụ
  views/                   # Các trang PHP dùng chung layout
  assets/app.css|app.js     # Design system & tương tác POS/chat
  database/schema.sql      # Database mới
  database/demo_seed.sql   # Món/nguyên liệu/công thức demo
  scripts/create_admin.php # Tạo admin an toàn bằng CLI
  scripts/smoke.php        # Kiểm tra môi trường/DB
```

## Giới hạn chưa triển khai

- **Chưa có tích hợp cổng thanh toán ngân hàng thật**; chuyển khoản là xác nhận thủ công; sandbox là mô phỏng.
- Chatbot chạy quy tắc nội bộ, **không phải mô hình AI sinh văn bản** hay OpenAI API.
- Chưa có quản lý nhiều chi nhánh, ca thu ngân, công nợ, hóa đơn thuế, nhập kho từ nhà cung cấp, hoàn tiền/đảo kho khi hủy, báo cáo lãi ròng, ứng dụng mobile.
- Chưa thể kiểm thử kết nối MySQL trong môi trường tạo file nếu thiếu MySQL server/PDO MySQL; chạy `scripts/smoke.php` trên XAMPP để xác nhận.
- Cần bổ sung kiểm thử tích hợp và UAT trước khi gọi là bản production.

## An toàn

Các truy vấn nghiệp vụ sử dụng prepared statements; checkout sử dụng transaction và `SELECT ... FOR UPDATE` để hạn chế bán vượt kho khi hai thu ngân thanh toán đồng thời; form POST có CSRF; dữ liệu đầu ra được escape. Chỉ admin tạo tài khoản, manager/admin chỉnh thực đơn và kho. **Không dùng tài khoản mặc định** trong ZIP.
