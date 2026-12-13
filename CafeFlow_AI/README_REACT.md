# CafeFlow AI — React + PHP/MySQL Integration

**Đề tài:** Xây dựng phần mềm bán hàng và quản lý nguyên liệu quán cà phê tích hợp Chatbot AI.  
**Framework:** React 19 + Vite 6 + TypeScript + Tailwind CSS 3 + Motion + Lucide + Recharts + TanStack Query; PHP 8 + PDO MySQL/MariaDB.

## Gói chứa những gì?

- `frontend/` — mã nguồn giao diện React với dashboard, POS, hóa đơn, thực đơn, danh mục, kho, công thức, biến động kho, báo cáo, AI Demo, nhân viên và cấu hình đọc.
- `api.php` — API JSON dùng chung cùng DB, session, CSRF, kiểm tra quyền; **dùng lại `CafeService.php`** khi checkout, cập nhật kho, công thức và báo cáo.
- `app/`, `database/`, `scripts/`, `views/`, `assets/`, `index.php` — backend và PHP giao diện nguyên bản. Không xóa các trang đang có.
- `INSTALL_REACT_WINDOWS.ps1` — script hướng dẫn cài gói npm và build giao diện sau khi đặt vào XAMPP.
- `frontend/public/.htaccess` — cấu hình Apache cho BrowserRouter sau khi Vite build.

## Cài đặt Windows / XAMPP

1. **Sao lưu** bản CafeFlow_AI đang có trong `C:\xampp\htdocs\CafeFlow_AI` sang thư mục khác. Không xóa database `cafeflow_ai` đã import. Đừng import `database/schema.sql` hoặc SQL full-import vào DB đang có dữ liệu nếu không kiểm tra trước.
2. Giải nén gói này, sao chép **nội dung thư mục `CafeFlow_AI_React_Integrated`** vào `C:\xampp\htdocs\CafeFlow_AI`. Tên thư mục sau cùng phải **đúng `CafeFlow_AI`** vì URL/frontend hiện cấu hình theo tên này.
3. Bật Apache (port 8080 của máy bạn) và MySQL trong XAMPP. Cập nhật `.env`: `DB_HOST`, `DB_PORT`, `DB_NAME=cafeflow_ai`, `DB_USER`, `DB_PASSWORD`. Nếu đã có `.env` bản cũ, giữ lại, không ghi đè.
4. Máy phải cài **Node.js LTS + npm** và có Internet để cài dependencies. Mở PowerShell tại thư mục project:
   ```powershell
   cd 'C:\xampp\htdocs\CafeFlow_AI'
   .\INSTALL_REACT_WINDOWS.ps1
   ```
   Nếu policy không cho chạy script, chạy lệnh thủ công:
   ```powershell
   cd 'C:\xampp\htdocs\CafeFlow_AI\frontend'
   npm install
   npm run build
   ```
5. Mở **http://localhost:8080/CafeFlow_AI/web/**. URL PHP phiên bản cũ vẫn ở **http://localhost:8080/CafeFlow_AI/**. Cả hai dùng **cùng database**.
6. Chưa có Admin? Trong PowerShell tại thư mục gốc:
   ```powershell
   & 'C:\xampp\php\php.exe' '.\scripts\create_admin.php' admin 'MậtKhẩuRiêngÍtNhất10KýTự' 'Quản trị viên'
   ```
7. Nếu máy bạn dùng cổng Apache 80, thay `:8080` thành không có cổng khi truy cập. **Cổng MySQL** thường là 3306 và khác cổng Apache 8080.

## Kiểm thử nhanh

- `http://localhost:8080/CafeFlow_AI/api.php?action=bootstrap` phải trả JSON (không cần đăng nhập); `user` = `null` nếu chưa đăng nhập.
- Mở React, đăng nhập Admin → Thực đơn → Kho → Công thức → POS → thanh toán sandbox → Hóa đơn → Báo cáo → AI Demo.
- Sau thanh toán, kiểm tra đơn và tồn kho đều thay đổi; thử thanh toán vượt tồn kho, API phải trả lỗi và **không ghi hóa đơn**.
- Nhân viên role `cashier` không được gọi trực tiếp API quản lý báo cáo/nhân sự; backend trả HTTP 403.

## Trạng thái kiểm thử ở môi trường tạo gói

- PHP: đã qua `php -l` trên toàn bộ file.
- TypeScript/TSX: đã kiểm tra cú pháp bằng TypeScript transpile diagnostics.
- **Chưa build npm / chưa chạy kiểm thử tích hợp MySQL** tại môi trường tạo gói vì không có kết nối tới npm registry và PHP ở đây không có `pdo_mysql`.
- **Chưa xác nhận chạy hoàn chỉnh trên Windows/XAMPP**. Cần chạy `npm install`, `npm run build`, đăng nhập và UAT theo `TEST_CASES_REACT.md`.

## Giới hạn thực tế

- Chatbot là chế độ **demo theo quy tắc**, không phải LLM trả phí.
- Chuyển khoản chỉ ghi nhận **thủ công**.
- Form cài đặt hiện hiển thị thông tin, **chưa hỗ trợ lưu hồ sơ quán hoặc đổi mật khẩu**.
- Chưa có quản lý ca, hoàn tiền/hoàn kho, hóa đơn thuế, nhiều chi nhánh, upload hình ảnh món, xác thực chuyển khoản ngân hàng thật.
- Bộ frontend dùng các thành phần UI tái sử dụng theo tinh thần shadcn; **chưa được tạo bằng shadcn CLI** do hạn chế tải npm trong môi trường tạo.
