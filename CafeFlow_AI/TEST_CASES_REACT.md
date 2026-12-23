# UAT checklist — CafeFlow AI React + PHP API

| ID | Kịch bản | Kỳ vọng | Trạng thái |
|---|---|---|---|
| AUTH-01 | Admin đăng nhập | Có session + CSRF | Chưa kiểm thử MySQL |
| AUTH-02 | Sai mật khẩu | HTTP 401 | Chưa kiểm thử MySQL |
| AUTH-03 | Cashier gọi API nhân sự | HTTP 403 | Chưa kiểm thử MySQL |
| AUTH-04 | Gửi POST không có X-CSRF-Token | HTTP 419 | Chưa kiểm thử PHP runtime |
| MENU-01 | Tạo món + giá + danh mục | Có trong POS sau cập nhật | Chưa kiểm thử MySQL |
| ING-01 | Nhập kho 100g | Tồn tăng 100, sinh movement restock | Chưa kiểm thử MySQL |
| RECIPE-01 | Thêm định lượng món | Được POS dùng khi thanh toán | Chưa kiểm thử MySQL |
| POS-01 | Bán 2 ly theo công thức | Tạo order + item, trừ kho, movement | Chưa kiểm thử MySQL |
| POS-02 | Đơn vượt tồn | API 422 và transaction rollback | Chưa kiểm thử MySQL |
| POS-03 | Click thanh toán nhanh nhiều lần | Mỗi lần thanh toán gửi `request_id`; gửi lại trả đúng hóa đơn cũ, khác nội dung → 409 | PASS (`tests/pay05_api.py`, MariaDB 10.11) |
| REPORT-01 | Sau thanh toán | Dashboard và báo cáo đọc dữ liệu mới | Chưa kiểm thử MySQL |
| AI-01 | Hỏi doanh thu hôm nay | Trả lời rule-based từ DB | Chưa kiểm thử MySQL |
| RWD-01 | Điện thoại 390px và tablet | Layout, sidebar, cart thích ứng | Chưa kiểm thử trình duyệt |

Không đánh dấu PASS khi chưa chạy trên XAMPP của người dùng.
| POS-04 | Chuyển khoản | Chỉ Leader/Chủ quán; cần mã giao dịch + số tiền khớp tổng; mã không dùng lại | PASS (`tests/pay05_api.py`) |
| POS-05 | Đơn Demo | Có hóa đơn, không trừ kho, không vào doanh thu/báo cáo/AI | PASS (`tests/pay05_api.py`) |
| POS-06 | Giữ đơn theo bàn | Đổi bàn không mất món; bàn hiện số món đang giữ | PASS (`tests/pos_ui_e2e.mjs`) |
