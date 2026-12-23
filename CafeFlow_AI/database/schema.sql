CREATE DATABASE IF NOT EXISTS cafeflow_ai CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cafeflow_ai;
CREATE TABLE IF NOT EXISTS users (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,username VARCHAR(60) NOT NULL UNIQUE,full_name VARCHAR(120) NOT NULL,
 password_hash VARCHAR(255) NOT NULL,role ENUM('admin','manager','cashier') NOT NULL DEFAULT 'cashier',
 is_active TINYINT(1) NOT NULL DEFAULT 1,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS categories (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,name VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS menu_items (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,category_id INT UNSIGNED NULL,name VARCHAR(160) NOT NULL,
 price DECIMAL(13,2) NOT NULL DEFAULT 0,is_active TINYINT(1) NOT NULL DEFAULT 1,
 FOREIGN KEY(category_id) REFERENCES categories(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ingredients (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,name VARCHAR(160) NOT NULL UNIQUE,unit VARCHAR(20) NOT NULL,
 stock_qty DECIMAL(16,3) NOT NULL DEFAULT 0,min_qty DECIMAL(16,3) NOT NULL DEFAULT 0,unit_cost DECIMAL(13,2) NOT NULL DEFAULT 0
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS recipes (
 menu_item_id INT UNSIGNED NOT NULL,ingredient_id INT UNSIGNED NOT NULL,quantity DECIMAL(16,3) NOT NULL,
 PRIMARY KEY(menu_item_id,ingredient_id), FOREIGN KEY(menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
 FOREIGN KEY(ingredient_id) REFERENCES ingredients(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS orders (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,order_code VARCHAR(32) NOT NULL UNIQUE,
 total DECIMAL(14,2) NOT NULL,estimated_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
 payment_method ENUM('cash','transfer','sandbox') NOT NULL,status ENUM('paid','cancelled') NOT NULL DEFAULT 'paid',
 note VARCHAR(500) NULL,created_by INT UNSIGNED NOT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_orders_created_at(created_at),FOREIGN KEY(created_by) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS order_items (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,order_id BIGINT UNSIGNED NOT NULL,
 menu_item_id INT UNSIGNED NULL,item_name VARCHAR(160) NOT NULL,quantity INT UNSIGNED NOT NULL,
 unit_price DECIMAL(13,2) NOT NULL,line_total DECIMAL(14,2) NOT NULL,
 FOREIGN KEY(order_id) REFERENCES orders(id),FOREIGN KEY(menu_item_id) REFERENCES menu_items(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS inventory_movements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,ingredient_id INT UNSIGNED NOT NULL,
 change_qty DECIMAL(16,3) NOT NULL,movement_type ENUM('sale','restock','adjust') NOT NULL,
 order_id BIGINT UNSIGNED NULL,note VARCHAR(300) NULL,created_by INT UNSIGNED NOT NULL,created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(ingredient_id) REFERENCES ingredients(id),FOREIGN KEY(order_id) REFERENCES orders(id),
 FOREIGN KEY(created_by) REFERENCES users(id),INDEX idx_movements_created_at(created_at)
) ENGINE=InnoDB;
INSERT IGNORE INTO categories(name) VALUES ('Cà phê'),('Trà'),('Đồ ăn nhẹ');

-- ===== v2 (idempotent, safe to re-run on an existing cafeflow_ai database) =====
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS icon VARCHAR(16) NULL, ADD COLUMN IF NOT EXISTS description VARCHAR(300) NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal DECIMAL(14,2) NULL,
 ADD COLUMN IF NOT EXISTS discount DECIMAL(14,2) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS order_type ENUM('dine_in','take_away') NOT NULL DEFAULT 'take_away',
 ADD COLUMN IF NOT EXISTS table_label VARCHAR(30) NULL,
 ADD COLUMN IF NOT EXISTS cash_received DECIMAL(14,2) NULL,
 ADD COLUMN IF NOT EXISTS cancelled_at DATETIME NULL,
 ADD COLUMN IF NOT EXISTS cancelled_by INT UNSIGNED NULL,
 ADD COLUMN IF NOT EXISTS cancel_reason VARCHAR(300) NULL;
ALTER TABLE inventory_movements MODIFY movement_type ENUM('sale','restock','adjust','cancel') NOT NULL;
CREATE TABLE IF NOT EXISTS settings (
 setting_key VARCHAR(60) PRIMARY KEY, setting_value VARCHAR(1000) NOT NULL DEFAULT ''
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS api_tokens (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, token_hash CHAR(64) NOT NULL UNIQUE,
 device VARCHAR(120) NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, last_used_at DATETIME NULL, expires_at DATETIME NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
INSERT IGNORE INTO settings(setting_key,setting_value) VALUES ('store_name','CafeFlow Coffee'),('store_address',''),('store_phone',''),('wifi_password',''),('receipt_footer','Cảm ơn quý khách, hẹn gặp lại!'),('bank_bin',''),('bank_account',''),('bank_holder','');

-- ===== v3: tables, attendance, payroll (idempotent) =====
-- Roles keep their codes: admin = Chủ quán (owner), manager = Leader, cashier = Thu ngân.
ALTER TABLE users ADD COLUMN IF NOT EXISTS hourly_rate DECIMAL(12,2) NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS cafe_tables (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(30) NOT NULL UNIQUE,
 area VARCHAR(60) NOT NULL DEFAULT 'Trong nhà', seats TINYINT UNSIGNED NOT NULL DEFAULT 4, is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;
INSERT IGNORE INTO cafe_tables(name,area,seats) VALUES
 ('B1','Trong nhà',2),('B2','Trong nhà',2),('B3','Trong nhà',4),('B4','Trong nhà',4),('B5','Trong nhà',4),('B6','Trong nhà',6),
 ('S1','Sân vườn',4),('S2','Sân vườn',4),('S3','Sân vườn',6);
CREATE TABLE IF NOT EXISTS attendance (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL,
 check_in DATETIME NOT NULL, check_out DATETIME NULL, note VARCHAR(300) NULL, edited_by INT UNSIGNED NULL,
 FOREIGN KEY(user_id) REFERENCES users(id), INDEX idx_attendance_user(user_id, check_in)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS payroll_adjustments (
 user_id INT UNSIGNED NOT NULL, month CHAR(7) NOT NULL, bonus DECIMAL(14,2) NOT NULL DEFAULT 0,
 deduction DECIMAL(14,2) NOT NULL DEFAULT 0, note VARCHAR(300) NULL,
 PRIMARY KEY(user_id, month), FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB;
-- ===== v4: discount bills, 2nd bank, expenses, daily shift report, QR + face check-in (idempotent) =====
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_percent TINYINT UNSIGNED NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS discount_reason VARCHAR(60) NULL,
 ADD COLUMN IF NOT EXISTS bank TINYINT UNSIGNED NULL; -- transfer to bank 1 or bank 2 (settings)
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_descriptor TEXT NULL, ADD COLUMN IF NOT EXISTS face_photo MEDIUMTEXT NULL;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS in_photo MEDIUMTEXT NULL, ADD COLUMN IF NOT EXISTS out_photo MEDIUMTEXT NULL,
 ADD COLUMN IF NOT EXISTS face_match DECIMAL(5,3) NULL;
-- Money spent during the day: from the cash drawer (ket) or from the reserve fund (du_phong, refilled from cash at closing).
CREATE TABLE IF NOT EXISTS expenses (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, day DATE NOT NULL, amount DECIMAL(14,2) NOT NULL,
 description VARCHAR(200) NOT NULL, source ENUM('ket','du_phong') NOT NULL DEFAULT 'ket', created_by INT UNSIGNED NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(created_by) REFERENCES users(id), INDEX idx_expenses_day(day)) ENGINE=InnoDB;
-- One closed report per day (what was counted and confirmed by the leader / owner).
CREATE TABLE IF NOT EXISTS daily_reports (day DATE PRIMARY KEY, opening_cash DECIMAL(14,2) NOT NULL DEFAULT 0, reserve DECIMAL(14,2) NOT NULL DEFAULT 0,
 counted_cash DECIMAL(14,2) NULL, note VARCHAR(500) NULL, closed_by INT UNSIGNED NOT NULL, closed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(closed_by) REFERENCES users(id)) ENGINE=InnoDB;
INSERT IGNORE INTO settings(setting_key,setting_value) VALUES ('bank_name','Techcombank'),('bank2_name','Vietcombank'),('bank2_bin',''),('bank2_account',''),('bank2_holder',''),
 ('opening_cash','1000000'),('reserve_fund','5000000');-- ===== v5: role Nhân viên (staff), weekly schedule, shift swap / day-off requests, late penalty (idempotent) =====
-- staff = Nhân viên: only sees the menu, the schedule board, their own hours and their own pay.
ALTER TABLE users MODIFY role ENUM('admin','manager','cashier','staff') NOT NULL DEFAULT 'staff';
-- One planned shift per person per day. status 'off' = day off approved by the leader.
CREATE TABLE IF NOT EXISTS schedules (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, day DATE NOT NULL,
 start_time TIME NOT NULL, end_time TIME NOT NULL, status ENUM('work','off') NOT NULL DEFAULT 'work', note VARCHAR(200) NULL,
 created_by INT UNSIGNED NOT NULL, UNIQUE KEY uq_schedule(user_id, day), INDEX idx_schedule_day(day),
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(created_by) REFERENCES users(id)) ENGINE=InnoDB;
-- Staff ask, the leader approves: 'off' = day off, 'swap' = give the shift to a colleague.
CREATE TABLE IF NOT EXISTS shift_requests (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, schedule_id BIGINT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL,
 type ENUM('off','swap') NOT NULL, to_user_id INT UNSIGNED NULL, reason VARCHAR(300) NOT NULL,
 status ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending', decided_by INT UNSIGNED NULL, decided_at DATETIME NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_request_status(status),
 FOREIGN KEY(schedule_id) REFERENCES schedules(id) ON DELETE CASCADE, FOREIGN KEY(user_id) REFERENCES users(id)) ENGINE=InnoDB;
-- Late check-in compared with the schedule: from late_step_minutes late, one flat fine of late_step_amount (15 min = -50.000).
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS schedule_id BIGINT UNSIGNED NULL, ADD COLUMN IF NOT EXISTS late_minutes INT UNSIGNED NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS late_penalty DECIMAL(12,2) NOT NULL DEFAULT 0;
INSERT IGNORE INTO settings(setting_key,setting_value) VALUES ('late_step_minutes','15'),('late_step_amount','50000');-- ===== v6: purchase list (Order NVL) and base preparations (Set up nguyên liệu) =====
-- Packs the store buys: order quantity = max - stock (same rule as the store's order sheet).
CREATE TABLE IF NOT EXISTS supplies (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(160) NOT NULL UNIQUE,
 min_qty INT NOT NULL DEFAULT 0, max_qty INT NOT NULL DEFAULT 0, stock_qty INT NOT NULL DEFAULT 0,
 note VARCHAR(120) NULL, supplier VARCHAR(200) NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB;
-- Bases made in batches (foam, syrup, brewed tea…): ingredient lines + method.
CREATE TABLE IF NOT EXISTS preps (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL UNIQUE,
 ingredients TEXT NOT NULL, method TEXT NOT NULL) ENGINE=InnoDB;
-- ===== v7: pay rules by time band, full-time salary, approved overtime, F&B stock =====
-- part = paid by the hour by time band; full = monthly base salary for a fixed number of days.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pay_type ENUM('part','full') NOT NULL DEFAULT 'part',
  ADD COLUMN IF NOT EXISTS base_salary DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_adjustments ADD COLUMN IF NOT EXISTS allowance DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER bonus;
-- Overtime counts only once a leader approves it; paid at the band rate × multiplier.
CREATE TABLE IF NOT EXISTS overtime (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL,
  start_at DATETIME NOT NULL, minutes INT NOT NULL, reason VARCHAR(300) NOT NULL,
  status ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
  created_by INT UNSIGNED NOT NULL, decided_by INT UNSIGNED NULL, decided_at DATETIME NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY (user_id, start_at), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB;
INSERT IGNORE INTO settings(setting_key, setting_value) VALUES
  ('pay_rate_day','25000'),('pay_rate_eve','27000'),('pay_rate_night','32000'),
  ('allowance_day','20000'),('allowance_min_hours','6'),
  ('full_base','6500000'),('full_days','26'),('full_allowance_days','30'),('ot_multiplier','2');
-- Stock: ingredient group + waste (hủy hàng) movements for the stock in/out report.
ALTER TABLE ingredients ADD COLUMN IF NOT EXISTS category VARCHAR(60) NOT NULL DEFAULT 'Khác';
ALTER TABLE inventory_movements MODIFY movement_type ENUM('sale','restock','adjust','cancel','waste') NOT NULL;
-- v9: flat 50k fines — late, or forgot to punch in/out (missed); other fines set by the leader per shift.
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS missed TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS fine DECIMAL(12,2) NOT NULL DEFAULT 0;
UPDATE settings SET setting_value='15' WHERE setting_key='late_step_minutes' AND setting_value='10';

-- ===== v10: POS checkout safety (PAY-05) =====
-- request_id: one checkout attempt per (cashier, key); a retry returns the same invoice instead of charging twice.
-- transfer_reference: bank transaction code checked by a leader; one code can settle only one invoice.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS request_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS request_hash CHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS transfer_reference VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS transfer_reconciled TINYINT(1) NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_request ON orders(created_by, request_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_transfer_ref ON orders(transfer_reference);
