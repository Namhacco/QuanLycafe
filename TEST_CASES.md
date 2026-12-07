# Kiểm thử luồng CafeFlow AI trên XAMPP

Các test case dưới đây **chưa được chạy với MySQL** trong môi trường tạo file. Chạy trên máy nhóm sau khi import schema.

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| AUTH-01 | Đăng nhập đúng admin | Vào dashboard, sidebar đầy đủ |
| AUTH-02 | Đăng nhập sai mật khẩu | Báo sai thông tin, không có session |
| AUTH-03 | Cashier truy cập `?r=reports` | HTTP 403, không xem được báo cáo |
| MENU-01 | Admin thêm món và cấu hình công thức | Món xuất hiện POS khi trạng thái đang bán |
| MENU-02 | Thử bán món chưa có công thức | Bị từ chối, không tạo đơn |
| POS-01 | Chọn 2 ly Cà phê sữa, thanh toán sandbox | Một hóa đơn paid, `order_items` 2 ly, trừ 40g cà phê và 70ml sữa đặc |
| POS-02 | Bán vượt tồn kho | Rollback toàn bộ, tổng đơn và tồn kho không thay đổi |
| POS-03 | Sửa JSON giỏ hàng phía client để thay giá | Server tính lại từ DB, không chấp nhận giá giả |
| POS-04 | Hai thiết bị bán cùng nguyên liệu gần cạn | Transaction + FOR UPDATE bảo đảm không bán vượt tồn kho |
| STOCK-01 | Nhập thêm 500ml sữa tươi | Tồn kho +500, có bản ghi nhập `inventory_movements` |
| REPORT-01 | Xem doanh thu ngày sau POS-01 | Doanh thu, giá vốn, lãi gộp cập nhật |
| AI-01 | Hỏi “Doanh thu hôm nay?” | Trả số liệu thật khớp dashboard |
| AI-02 | Hỏi “Nguyên liệu sắp hết?” | Danh sách nguyên liệu dưới min_qty |
| UI-01 | Mở trên màn hình nhỏ | Sidebar điều hướng cuộn ngang, POS chuyển 1 cột |
| SEC-01 | Thiếu CSRF token trong POST | HTTP 419 hoặc thông báo lỗi |
| SEC-02 | Truy cập `database/schema.sql`, `.env` bằng URL | Bị chặn nếu Apache bật AllowOverride/htaccess |

## Lưu ý khi demo
- Thanh toán **cash/transfer/sandbox** đều ghi nhận là đã xác nhận trong demo; `transfer` không tự kiểm tra giao dịch ngân hàng.
- Giá vốn mang tính ước tính theo định lượng và giá nhập được cấu hình tại thời điểm bán.
- Hóa đơn đã thanh toán chưa có luồng hủy/hoàn; không sửa trực tiếp các bản ghi order bằng SQL để trình diễn.
