<?php
declare(strict_types=1);

/** Stock forecast, alerts and the assistant. Everything is computed from the database (no paid AI API). */
final class InsightService {
    public function __construct(private PDO $db, private bool $owner = false, private bool $lead = false) {}

    /**
     * Days of stock left per ingredient, from the average daily use of the last 14 days.
     * status: out (hết), low (dưới ngưỡng hoặc còn ≤ 3 ngày), soon (≤ 7 ngày), ok.
     * order_qty: what to buy to cover 7 more days above the alert threshold.
     */
    public function forecast(): array {
        $rows = $this->db->query("SELECT i.id, i.name, i.unit, i.stock_qty, i.min_qty,
            COALESCE(-SUM(CASE WHEN m.movement_type IN ('sale','cancel') AND m.created_at >= CURDATE() - INTERVAL 14 DAY THEN m.change_qty END), 0) used,
            COALESCE(GREATEST(1, LEAST(14, DATEDIFF(CURDATE(), MIN(CASE WHEN m.movement_type='sale' THEN m.created_at END)) + 1)), 14) days
            FROM ingredients i LEFT JOIN inventory_movements m ON m.ingredient_id=i.id GROUP BY i.id ORDER BY i.name")->fetchAll();
        foreach ($rows as &$r) {
            $stock = (float)$r['stock_qty']; $min = (float)$r['min_qty'];
            $daily = max(0, (float)$r['used']) / (float)$r['days'];
            $left = $daily > 0 ? $stock / $daily : null;
            $r['daily_use'] = round($daily, 3);
            $r['days_left'] = $left === null ? null : round($left, 1);
            $r['status'] = $stock <= 0 ? 'out' : ($stock <= $min || ($left !== null && $left <= 3) ? 'low' : ($left !== null && $left <= 7 ? 'soon' : 'ok'));
            $r['order_qty'] = $r['status'] === 'ok' ? 0 : (float)ceil(max(0, $daily * 7 + $min - $stock));
            unset($r['used'], $r['days']);
        }
        usort($rows, fn($a, $b) => [$this->rank($a['status']), $a['days_left'] ?? 1e9] <=> [$this->rank($b['status']), $b['days_left'] ?? 1e9]);
        return $rows;
    }

    private function rank(string $status): int { return ['out' => 0, 'low' => 1, 'soon' => 2, 'ok' => 3][$status]; }

    /** Bell notifications: stock to order now, plus store issues for the leader / owner. */
    public function alerts(): array {
        $out = [];
        foreach ($this->forecast() as $f) {
            if ($f['status'] === 'ok' || $f['status'] === 'soon') continue;
            $left = $f['status'] === 'out' ? 'đã hết' : ($f['days_left'] === null ? 'dưới ngưỡng' : 'còn khoảng ' . $f['days_left'] . ' ngày');
            $out[] = ['level' => $f['status'] === 'out' ? 'bad' : 'warning', 'title' => $f['name'] . ' ' . $left,
                'text' => 'Tồn ' . (float)$f['stock_qty'] . ' ' . $f['unit'] . ($f['order_qty'] ? ' · nên nhập thêm ' . $f['order_qty'] . ' ' . $f['unit'] : ''), 'link' => '/ingredients'];
        }
        if ($this->lead) {
            $n = (int)$this->db->query("SELECT COUNT(*) FROM shift_requests WHERE status='pending'")->fetchColumn();
            if ($n) $out[] = ['level' => 'bad', 'title' => "$n đơn đổi ca / xin off chờ duyệt", 'text' => 'Duyệt để lịch làm cập nhật cho mọi người.', 'link' => '/schedule'];
            $y =$this->db->query("SELECT COUNT(*) FROM orders WHERE DATE(created_at)=CURDATE()-INTERVAL 1 DAY")->fetchColumn();
            $closed = $this->db->query("SELECT COUNT(*) FROM daily_reports WHERE day=CURDATE()-INTERVAL 1 DAY")->fetchColumn();
            if ($y && !$closed) $out[] = ['level' => 'warning', 'title' => 'Báo cáo ca hôm qua chưa chốt', 'text' => 'Kiểm tiền, nhập chi tiêu và refill dự phòng.', 'link' => '/daily'];
            foreach ($this->db->query("SELECT u.full_name, a.check_in FROM attendance a JOIN users u ON u.id=a.user_id WHERE a.check_out IS NULL AND a.check_in < NOW() - INTERVAL 12 HOUR") as $a)
                $out[] = ['level' => 'warning', 'title' => $a['full_name'] . ' quên kết thúc ca', 'text' => 'Vào ca lúc ' . $a['check_in'] . '.', 'link' => '/attendance'];
        }
        if ($this->owner) {
            $n = (int)$this->db->query("SELECT COUNT(*) FROM users WHERE is_active=1 AND role<>'admin' AND face_descriptor IS NULL")->fetchColumn();
            if ($n) $out[] = ['level' => 'neutral', 'title' => "$n nhân viên chưa đăng ký khuôn mặt", 'text' => 'Đăng ký ở Kiosk chấm công để họ chấm công được.', 'link' => '/kiosk'];
        }
        return $out;
    }

    public function assistant(string $message): string {
        $q = mb_strtolower(trim($message));
        $has = fn(string $re) => (bool)preg_match('/(' . $re . ')/u', $q);
        $m = fn($v) => money($v);
        $one = fn(string $sql) => $this->db->query($sql)->fetch();
        $all = fn(string $sql) => $this->db->query($sql)->fetchAll();
        if ($q === '') return 'Hãy nhập câu hỏi về doanh thu, tồn kho, nhập hàng, giờ cao điểm, chi tiêu…';

        if ($has('dự báo doanh thu|ngày mai|cuối tuần')) {
            $r = $one("SELECT AVG(t) avg FROM (SELECT DATE(created_at) d, SUM(total) t FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND created_at >= CURDATE() - INTERVAL 28 DAY
                AND DAYOFWEEK(created_at)=DAYOFWEEK(CURDATE() + INTERVAL 1 DAY) GROUP BY d) x");
            return 'Dự báo doanh thu ngày mai (trung bình cùng thứ trong 4 tuần qua): ' . $m($r['avg'] ?? 0) . '. Chỉ là ước tính, chưa tính sự kiện hoặc thời tiết.';
        }
        if ($has('dự báo|bao lâu|khi nào hết|sắp hết|nhập hàng|đặt hàng|order hàng|cần mua|tồn kho|nguyên liệu|hết hàng')) {
            $f = array_filter($this->forecast(), fn($x) => $x['status'] !== 'ok');
            if (!$f) return 'Kho đang ổn: không nguyên liệu nào sắp hết trong 7 ngày tới (theo mức dùng 14 ngày gần nhất).';
            $lines = array_map(fn($x) => '• ' . $x['name'] . ': tồn ' . (float)$x['stock_qty'] . ' ' . $x['unit']
                . ($x['days_left'] === null ? '' : ', đủ ~' . $x['days_left'] . ' ngày')
                . ($x['order_qty'] ? ' → nên nhập ' . $x['order_qty'] . ' ' . $x['unit'] : ''), array_slice($f, 0, 10));
            return "Nguyên liệu cần chú ý (dự báo theo mức dùng 14 ngày):\n" . implode("\n", $lines);
        }
        if ($has('cao điểm|đông khách|giờ nào|khung giờ')) {
            $h = $all("SELECT HOUR(created_at) h, COUNT(*) n, SUM(total) t FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND created_at >= CURDATE() - INTERVAL 14 DAY GROUP BY h ORDER BY n DESC LIMIT 3");
            return $h ? 'Giờ đông khách nhất 14 ngày qua: ' . implode('; ', array_map(fn($x) => $x['h'] . 'h–' . ($x['h'] + 1) . 'h (' . $x['n'] . ' đơn, ' . $m($x['t']) . ')', $h)) . '. Nên xếp thêm người vào các khung này.' : 'Chưa đủ dữ liệu đơn hàng.';
        }
        if ($has('so sánh|tuần này|tuần trước|tăng|giảm doanh')) {
            $w = $one("SELECT COALESCE(SUM(CASE WHEN created_at >= CURDATE() - INTERVAL 6 DAY THEN total END),0) now_, COALESCE(SUM(CASE WHEN created_at < CURDATE() - INTERVAL 6 DAY THEN total END),0) prev
                FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND created_at >= CURDATE() - INTERVAL 13 DAY");
            $pct = (float)$w['prev'] > 0 ? round(((float)$w['now_'] - (float)$w['prev']) / (float)$w['prev'] * 100, 1) : null;
            return '7 ngày gần nhất: ' . $m($w['now_']) . '; 7 ngày trước đó: ' . $m($w['prev']) . ($pct === null ? '.' : ' (' . ($pct >= 0 ? 'tăng ' : 'giảm ') . abs($pct) . '%).');
        }
        if ($has('bán chạy|bán chậm|món nào|món bán|top')) {
            $top = $all("SELECT oi.item_name, SUM(oi.quantity) n FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='paid' AND o.payment_method<>'sandbox' AND o.created_at >= CURDATE() - INTERVAL 6 DAY GROUP BY oi.item_name ORDER BY n DESC");
            $slow = $all("SELECT m.name FROM menu_items m WHERE m.is_active=1 AND m.id NOT IN (SELECT oi.menu_item_id FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='paid' AND o.payment_method<>'sandbox' AND o.created_at >= CURDATE() - INTERVAL 6 DAY AND oi.menu_item_id IS NOT NULL)");
            return 'Bán chạy 7 ngày: ' . (implode(', ', array_map(fn($x) => $x['item_name'] . ' (' . $x['n'] . ')', array_slice($top, 0, 5))) ?: 'chưa có') . '.'
                . ($slow ? "\nKhông bán được ly nào 7 ngày qua: " . implode(', ', array_column($slow, 'name')) . ' — cân nhắc khuyến mãi hoặc bỏ khỏi menu.' : '');
        }
        if ($has('giảm giá|bill|cổ đông|hủy')) {
            $d = $one("SELECT COUNT(*) n, COALESCE(SUM(discount),0) s FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND discount>0 AND DATE(created_at)=CURDATE()");
            $c = $one("SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM orders WHERE status='cancelled' AND DATE(created_at)=CURDATE()");
            return "Hôm nay có {$d['n']} bill giảm giá (tổng giảm " . $m($d['s']) . ") và {$c['n']} bill hủy (" . $m($c['s']) . '). Xem chi tiết ở Báo cáo ca.';
        }
        if ($has('chi tiêu|chi két|dự phòng|tiền két|tiền mặt')) {
            $e = $one("SELECT COALESCE(SUM(CASE WHEN source='ket' THEN amount END),0) ket, COALESCE(SUM(CASE WHEN source='du_phong' THEN amount END),0) dp FROM expenses WHERE day=CURDATE()");
            $cash = $one("SELECT COALESCE(SUM(total),0) t FROM orders WHERE status='paid' AND payment_method='cash' AND DATE(created_at)=CURDATE()")['t'];
            return 'Hôm nay: tiền mặt bán được ' . $m($cash) . ', chi két ' . $m($e['ket']) . ', chi dự phòng ' . $m($e['dp']) . ' (cần refill). Còn lại ' . $m((float)$cash - (float)$e['ket'] - (float)$e['dp']) . '.';
        }
        if ($this->lead && $has('nhân viên|ai đang|ca làm|chấm công')) {
            $p = $all("SELECT u.full_name, a.check_in FROM attendance a JOIN users u ON u.id=a.user_id WHERE a.check_out IS NULL");
            return $p ? 'Đang trong ca: ' . implode(', ', array_map(fn($x) => $x['full_name'] . ' (từ ' . substr($x['check_in'], 11, 5) . ')', $p)) . '.' : 'Hiện chưa ai vào ca.';
        }
        if ($has('lãi|lợi nhuận')) {
            if (!$this->owner) return 'Thông tin lãi chỉ chủ quán xem được.';
            return 'Lãi gộp ước tính hôm nay: ' . $m($one("SELECT COALESCE(SUM(total-estimated_cost),0) p FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at)=CURDATE()")['p']) . '. Chưa trừ mặt bằng, lương, điện nước.';
        }
        if ($has('món|menu|thực đơn|giá')) {
            $a = $all('SELECT name, price FROM menu_items WHERE is_active=1 ORDER BY name LIMIT 15');
            return $a ? 'Món đang bán: ' . implode('; ', array_map(fn($x) => $x['name'] . ' ' . $m($x['price']), $a)) . '.' : 'Chưa có món đang bán.';
        }
        if ($has('doanh thu|bán được|hôm nay|tổng quan|tình hình')) {
            $t = $one("SELECT COUNT(*) n, COALESCE(SUM(total),0) s, COALESCE(AVG(total),0) a FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at)=CURDATE()");
            $y = $one("SELECT COALESCE(SUM(total),0) s FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at)=CURDATE() - INTERVAL 1 DAY");
            $low = count(array_filter($this->forecast(), fn($x) => in_array($x['status'], ['out', 'low'], true)));
            return "Hôm nay: {$t['n']} hóa đơn, doanh thu " . $m($t['s']) . ' (hôm qua ' . $m($y['s']) . '), trung bình ' . $m($t['a']) . '/hóa đơn.'
                . ($low ? "\n$low nguyên liệu cần nhập ngay — hỏi “Cần nhập hàng gì?” để xem chi tiết." : "\nKho đang đủ hàng.");
        }
        return "Mình trả lời được:\n• Tình hình hôm nay / so sánh tuần\n• Dự báo doanh thu ngày mai\n• Cần nhập hàng gì? Bao lâu nữa hết?\n• Giờ cao điểm\n• Món bán chạy / bán chậm\n• Bill giảm giá, bill hủy\n• Chi tiêu, tiền két\n"
            . ($this->lead ? "• Ai đang trong ca\n" : '') . ($this->owner ? '• Lãi gộp hôm nay' : '');
    }
}
