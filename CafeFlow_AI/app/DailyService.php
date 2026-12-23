<?php
declare(strict_types=1);

/**
 * Daily shift report ("Báo cáo doanh thu ca tổng"): everything is computed from orders and expenses,
 * the leader only types the expenses and the cash counted at closing.
 *
 *   Tổng chi  = chi két + chi dự phòng (the reserve is refilled from cash: "RF TDP")
 *   Còn lại   = tiền mặt bán được − tổng chi
 *   Dư        = tiền đếm được − (tiền két đầu ca + còn lại)
 */
final class DailyService {
    public function __construct(private PDO $db, private array $settings) {}

    public function addExpense(string $day, float $amount, string $description, string $source, int $userId): void {
        if ($amount <= 0 || $amount > 1e9) throw new DomainException('Số tiền chi không hợp lệ.');
        if ($description === '' || mb_strlen($description) > 200) throw new DomainException('Ghi nội dung chi (tối đa 200 ký tự).');
        if (!in_array($source, ['ket', 'du_phong'], true)) throw new DomainException('Nguồn chi phải là tiền két hoặc dự phòng.');
        $this->db->prepare('INSERT INTO expenses(day,amount,description,source,created_by) VALUES(?,?,?,?,?)')->execute([$day, $amount, $description, $source, $userId]);
    }

    public function deleteExpense(int $id, int $userId, bool $lead): void {
        $s = $this->db->prepare('SELECT created_by, day FROM expenses WHERE id=?'); $s->execute([$id]); $e = $s->fetch();
        if (!$e) throw new DomainException('Không tìm thấy khoản chi.');
        if (!$lead && ((int)$e['created_by'] !== $userId || $e['day'] !== date('Y-m-d'))) throw new DomainException('Bạn chỉ xóa được khoản chi của mình trong hôm nay.');
        $this->db->prepare('DELETE FROM expenses WHERE id=?')->execute([$id]);
    }

    public function expenses(string $day): array {
        $s = $this->db->prepare('SELECT e.*, u.full_name FROM expenses e JOIN users u ON u.id=e.created_by WHERE e.day=? ORDER BY e.id');
        $s->execute([$day]); return $s->fetchAll();
    }

    /** Save what the leader counted; the report is then marked closed (reserve refilled). */
    public function close(string $day, float $openingCash, ?float $counted, string $note, int $userId): void {
        $this->db->prepare('INSERT INTO daily_reports(day,opening_cash,reserve,counted_cash,note,closed_by) VALUES(?,?,?,?,?,?)
            ON DUPLICATE KEY UPDATE opening_cash=VALUES(opening_cash),reserve=VALUES(reserve),counted_cash=VALUES(counted_cash),note=VALUES(note),closed_by=VALUES(closed_by),closed_at=NOW()')
            ->execute([$day, $openingCash, (float)$this->settings['reserve_fund'], $counted, mb_substr($note, 0, 500), $userId]);
    }

    public function report(string $day): array {
        $q = function (string $sql) use ($day): array { $s = $this->db->prepare($sql); $s->execute([$day]); return $s->fetchAll(); };
        $paid = "FROM orders o WHERE o.status='paid' AND o.payment_method<>'sandbox' AND DATE(o.created_at)=?";
        $sum = $q("SELECT COUNT(*) orders, COALESCE(SUM(total),0) revenue, COALESCE(SUM(discount),0) discount,
            COALESCE(SUM(CASE WHEN payment_method='cash' THEN total END),0) cash,
            COALESCE(SUM(CASE WHEN payment_method='transfer' AND COALESCE(bank,1)=1 THEN total END),0) bank1,
            COALESCE(SUM(CASE WHEN payment_method='transfer' AND bank=2 THEN total END),0) bank2,
            COALESCE(SUM(CASE WHEN payment_method='sandbox' THEN total END),0) other $paid")[0];
        $bills = $q("SELECT o.id, o.order_code, o.table_label, o.order_type, o.subtotal, o.discount, o.discount_percent, o.discount_reason, o.note, u.full_name
            FROM orders o JOIN users u ON u.id=o.created_by WHERE o.status='paid' AND o.payment_method<>'sandbox' AND o.discount>0 AND DATE(o.created_at)=? ORDER BY o.id");
        $cancelled = $q("SELECT o.id, o.order_code, o.total, o.cancel_reason FROM orders o WHERE o.status='cancelled' AND DATE(o.created_at)=? ORDER BY o.id");
        $expenses = $this->expenses($day);
        $saved = $q('SELECT d.*, u.full_name closed_by_name FROM daily_reports d JOIN users u ON u.id=d.closed_by WHERE d.day=?')[0] ?? null;

        $chiKet = array_sum(array_map(fn($e) => $e['source'] === 'ket' ? (float)$e['amount'] : 0, $expenses));
        $chiDp = array_sum(array_map(fn($e) => $e['source'] === 'du_phong' ? (float)$e['amount'] : 0, $expenses));
        $opening = $saved ? (float)$saved['opening_cash'] : (float)$this->settings['opening_cash'];
        $remain = (float)$sum['cash'] - $chiKet - $chiDp;
        $counted = $saved && $saved['counted_cash'] !== null ? (float)$saved['counted_cash'] : null;

        $r = [
            'day' => $day, 'orders' => (int)$sum['orders'], 'revenue' => (float)$sum['revenue'], 'discount' => (float)$sum['discount'],
            'cash' => (float)$sum['cash'], 'bank1' => (float)$sum['bank1'], 'bank2' => (float)$sum['bank2'], 'other' => (float)$sum['other'],
            'bank1_name' => $this->settings['bank_name'] ?: 'Chuyển khoản', 'bank2_name' => $this->settings['bank2_name'] ?: 'Ngân hàng 2',
            'opening_cash' => $opening, 'reserve' => $saved ? (float)$saved['reserve'] : (float)$this->settings['reserve_fund'],
            'chi_ket' => $chiKet, 'chi_dp' => $chiDp, 'refill' => $chiDp, 'total_spent' => $chiKet + $chiDp, 'remain' => $remain,
            'expected_drawer' => $opening + $remain, 'counted_cash' => $counted, 'surplus' => $counted === null ? null : $counted - $opening - $remain,
            'bills' => $bills, 'cancelled' => $cancelled, 'expenses' => $expenses, 'closed' => $saved,
        ];
        $r['text'] = $this->text($r);
        return $r;
    }

    /** Owner's month at a glance: revenue → minus ingredients, expenses, payroll = profit; shareholder bills; day by day. */
    public function ownerSummary(string $month, array $payroll): array {
        [$from, $to] = StaffService::range($month);
        $q = function (string $sql) use ($from, $to): array { $s = $this->db->prepare($sql); $s->execute([$from, $to]); return $s->fetchAll(); };
        $in = "o.status='paid' AND o.payment_method<>'sandbox' AND o.created_at >= ? AND o.created_at < ?";
        $t = $q("SELECT COUNT(*) bills, COALESCE(SUM(COALESCE(o.subtotal,o.total)),0) gross, COALESCE(SUM(o.discount),0) discount, COALESCE(SUM(o.total),0) revenue,
            COALESCE(SUM(o.estimated_cost),0) cost, COALESCE(SUM(CASE WHEN o.payment_method='cash' THEN o.total END),0) cash,
            COALESCE(SUM(CASE WHEN o.payment_method='transfer' THEN o.total END),0) transfer FROM orders o WHERE $in")[0];
        $byReason = $q("SELECT COALESCE(o.discount_reason,'Khác') reason, COUNT(*) bills, SUM(o.discount) value FROM orders o WHERE $in AND o.discount>0 GROUP BY reason ORDER BY value DESC");
        $holders = $q("SELECT o.id, o.created_at, o.table_label, o.discount value, o.note, u.full_name FROM orders o JOIN users u ON u.id=o.created_by
            WHERE $in AND o.discount_reason LIKE 'Cổ đông%' ORDER BY o.id DESC LIMIT 100");
        $exp = $q("SELECT source, SUM(amount) total FROM expenses WHERE day >= DATE(?) AND day < DATE(?) GROUP BY source");
        $expByWhat = $q("SELECT description, COUNT(*) times, SUM(amount) total FROM expenses WHERE day >= DATE(?) AND day < DATE(?) GROUP BY description ORDER BY total DESC LIMIT 8");
        $days = $q("SELECT DATE(o.created_at) day, SUM(o.total) revenue, SUM(o.estimated_cost) cost, COUNT(*) bills FROM orders o WHERE $in GROUP BY day ORDER BY day");
        $spentDay = array_column($q("SELECT day, SUM(amount) total FROM expenses WHERE day >= DATE(?) AND day < DATE(?) GROUP BY day"), 'total', 'day');
        foreach ($days as &$d) $d['expenses'] = (float)($spentDay[$d['day']] ?? 0);
        $top = $q("SELECT oi.item_name, SUM(oi.quantity) qty, SUM(oi.line_total) revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE $in GROUP BY oi.item_name ORDER BY qty DESC, revenue DESC LIMIT 10");
        // Best seller (by cups) of each of the last 12 months.
        $s = $this->db->prepare("SELECT DATE_FORMAT(o.created_at,'%Y-%m') month, oi.item_name, SUM(oi.quantity) qty, SUM(oi.line_total) revenue
            FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='paid' AND o.payment_method<>'sandbox' AND o.created_at >= ? AND o.created_at < ? GROUP BY month, oi.item_name ORDER BY month DESC, qty DESC");
        $s->execute([date('Y-m-01', strtotime("$month-01 -11 months")), $to]);
        $best = [];
        foreach ($s->fetchAll() as $r) {
            $best[$r['month']] ??= ['month' => $r['month'], 'item_name' => $r['item_name'], 'qty' => $r['qty'], 'revenue' => $r['revenue'], 'total_qty' => 0, 'runner_up' => null];
            $best[$r['month']]['total_qty'] += $r['qty'];
            if ($best[$r['month']]['item_name'] !== $r['item_name'] && !$best[$r['month']]['runner_up']) $best[$r['month']]['runner_up'] = "{$r['item_name']} ({$r['qty']} ly)";
        }
        $expenses = array_sum(array_column($exp, 'total'));
        $salary = array_sum(array_column($payroll, 'net'));
        $holderValue = array_sum(array_column($holders, 'value'));
        return ['month' => $month, 'totals' => $t + [
                'expenses' => $expenses, 'expenses_ket' => (float)(array_column($exp, 'total', 'source')['ket'] ?? 0),
                'expenses_dp' => (float)(array_column($exp, 'total', 'source')['du_phong'] ?? 0),
                'payroll' => $salary, 'hours' => array_sum(array_column($payroll, 'hours')), 'penalty' => array_sum(array_column($payroll, 'penalty')),
                'shareholder' => $holderValue, 'shareholder_bills' => count($holders),
                'profit' => (float)$t['revenue'] - (float)$t['cost'] - $expenses - $salary],
            'discounts' => $byReason, 'shareholder_bills' => $holders, 'expense_items' => $expByWhat, 'days' => $days, 'top' => $top, 'best_by_month' => array_values($best),
            'payroll' => array_map(fn($r) => array_intersect_key($r, array_flip(['user_id', 'full_name', 'pay_type', 'cong', 'hours', 'salary', 'allowance', 'ot_pay', 'bonus', 'extra_allowance', 'deduction', 'penalty', 'net'])), $payroll)];
    }

    /** Monthly revenue workbook: one row per day + discount bills, items, expenses, hours. Cost / profit only for the owner. */
    public function exportMonth(string $month, string $storeName, bool $owner): string {
        [$from, $to] = StaffService::range($month);
        $q = function (string $sql) use ($from, $to): array { $s = $this->db->prepare($sql); $s->execute([$from, $to]); return $s->fetchAll(); };
        $in = "o.created_at >= ? AND o.created_at < ?";
        $days = [];
        foreach ($q("SELECT DATE(o.created_at) d, COUNT(*) n, SUM(COALESCE(o.subtotal,o.total)) gross, SUM(o.discount) disc, SUM(o.total) rev,
                SUM(CASE WHEN o.payment_method='cash' THEN o.total ELSE 0 END) cash,
                SUM(CASE WHEN o.payment_method='transfer' AND COALESCE(o.bank,1)=1 THEN o.total ELSE 0 END) b1,
                SUM(CASE WHEN o.payment_method='transfer' AND o.bank=2 THEN o.total ELSE 0 END) b2,
                SUM(CASE WHEN o.payment_method='sandbox' THEN o.total ELSE 0 END) other, SUM(o.estimated_cost) cost
                FROM orders o WHERE o.status='paid' AND o.payment_method<>'sandbox' AND $in GROUP BY d") as $r) $days[$r['d']] = $r;
        $cancel = array_column($q("SELECT DATE(o.created_at) d, COUNT(*) n FROM orders o WHERE o.status='cancelled' AND $in GROUP BY d"), 'n', 'd');
        $exp = []; foreach ($q("SELECT day d, SUM(CASE WHEN source='ket' THEN amount ELSE 0 END) ket, SUM(CASE WHEN source='du_phong' THEN amount ELSE 0 END) dp
                FROM expenses WHERE day >= DATE(?) AND day < DATE(?) GROUP BY day") as $r) $exp[$r['d']] = $r;
        $closed = array_flip(array_column($q('SELECT day FROM daily_reports WHERE day >= DATE(?) AND day < DATE(?)'), 'day'));

        [$y, $m] = explode('-', $month);
        $b1 = $this->settings['bank_name'] ?: 'Ngân hàng 1'; $b2 = $this->settings['bank2_name'] ?: 'Ngân hàng 2';
        $head = ['Ngày', 'Thứ', 'Số bill', 'Tiền món', 'Giảm giá', 'Doanh thu', 'Tiền mặt', $b1, $b2, 'Khác', 'Chi két', 'Chi dự phòng', 'Tổng chi', 'Tiền mặt còn lại', 'Bill hủy'];
        if ($owner) array_push($head, 'Giá vốn', 'Lãi gộp');
        $head[] = 'Đã chốt ca';
        $sheet = [["BÁO CÁO DOANH THU THÁNG $m/$y — $storeName"], ['Xuất lúc ' . date('H:i d/m/Y') . '. Tiền mặt còn lại = tiền mặt bán được − chi két − chi dự phòng (đã refill).'], [], $head];
        $sum = array_fill(0, count($head), 0.0);
        $wd = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
        $last = min(strtotime(substr($to, 0, 10)) - 86400, strtotime(date('Y-m-d')));
        for ($t = strtotime(substr($from, 0, 10)); $t <= $last; $t += 86400) {
            $d = date('Y-m-d', $t); $r = $days[$d] ?? []; $e = $exp[$d] ?? [];
            $n = fn($k) => (float)($r[$k] ?? 0);
            $ket = (float)($e['ket'] ?? 0); $dp = (float)($e['dp'] ?? 0);
            $row = [date('d/m/Y', $t), $wd[(int)date('w', $t)], (int)($r['n'] ?? 0), $n('gross'), $n('disc'), $n('rev'), $n('cash'), $n('b1'), $n('b2'), $n('other'),
                $ket, $dp, $ket + $dp, $n('cash') - $ket - $dp, (int)($cancel[$d] ?? 0)];
            if ($owner) array_push($row, $n('cost'), $n('rev') - $n('cost'));
            $row[] = isset($closed[$d]) ? 'Đã chốt' : ($r ? 'Chưa chốt' : '');
            foreach ($row as $k => $v) if ($k >= 2 && (is_int($v) || is_float($v))) $sum[$k] += $v;
            $sheet[] = $row;
        }
        $total = ['TỔNG THÁNG', ''];
        for ($k = 2; $k < count($head) - 1; $k++) $total[] = $sum[$k];
        $total[] = '';
        $sheet[] = $total;

        $bills = [['Ngày', 'Giờ', 'Số bill', 'Bàn', '% giảm', 'Tiền món', 'Giảm', 'Thu', 'Lý do', 'Nhân viên', 'Ghi chú']];
        foreach ($q("SELECT o.*, u.full_name FROM orders o JOIN users u ON u.id=o.created_by WHERE o.status='paid' AND o.payment_method<>'sandbox' AND o.discount>0 AND $in ORDER BY o.id") as $b)
            $bills[] = [date('d/m/Y', strtotime($b['created_at'])), substr($b['created_at'], 11, 5), str_pad((string)$b['id'], 6, '0', STR_PAD_LEFT), $b['table_label'] ?: 'Mang đi',
                (int)$b['discount_percent'], (float)$b['subtotal'], (float)$b['discount'], (float)$b['total'], (string)$b['discount_reason'], $b['full_name'], (string)$b['note']];

        $items = [['Món', 'Số ly', 'Doanh thu (trước giảm giá)', '% doanh thu']];
        $rows = $q("SELECT oi.item_name, SUM(oi.quantity) n, SUM(oi.line_total) t FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='paid' AND o.payment_method<>'sandbox' AND $in GROUP BY oi.item_name ORDER BY t DESC");
        $all = array_sum(array_column($rows, 't')) ?: 1;
        foreach ($rows as $r) $items[] = [$r['item_name'], (int)$r['n'], (float)$r['t'], round((float)$r['t'] / $all * 100, 1)];

        $spent = [['Ngày', 'Nguồn', 'Nội dung', 'Số tiền', 'Người ghi']];
        foreach ($q("SELECT e.*, u.full_name FROM expenses e JOIN users u ON u.id=e.created_by WHERE e.day >= DATE(?) AND e.day < DATE(?) ORDER BY e.day, e.id") as $e)
            $spent[] = [date('d/m/Y', strtotime($e['day'])), $e['source'] === 'ket' ? 'Tiền két' : 'Quỹ dự phòng', $e['description'], (float)$e['amount'], $e['full_name']];

        $hours = [['Khung giờ', 'Số bill', 'Doanh thu', 'TB / bill']];
        foreach ($q("SELECT HOUR(o.created_at) h, COUNT(*) n, SUM(o.total) t FROM orders o WHERE o.status='paid' AND o.payment_method<>'sandbox' AND $in GROUP BY h ORDER BY h") as $h)
            $hours[] = [sprintf('%02d:00–%02d:00', $h['h'], $h['h'] + 1), (int)$h['n'], (float)$h['t'], round((float)$h['t'] / (int)$h['n'])];

        return Xlsx::build([
            ['Tổng hợp theo ngày', $sheet, [0, 3, count($sheet) - 1], array_merge([12, 6, 8], array_fill(0, count($head) - 4, 14), [12])],
            ['Bill giảm giá', $bills, [0], [12, 7, 9, 10, 8, 12, 12, 12, 16, 18, 24]],
            ['Món bán', $items, [0], [28, 10, 22, 12]],
            ['Chi tiêu', $spent, [0], [12, 14, 34, 14, 18]],
            ['Theo giờ', $hours, [0], [14, 10, 16, 14]],
        ]);
    }

    /** The message the leader pastes into the group chat, same layout as the paper report. */
    private function text(array $r): string {
        $m = fn($v) => number_format((float)$v, 0, ',', '.');
        $billNo = fn($b) => str_pad((string)$b['id'], 6, '0', STR_PAD_LEFT);
        $who = fn($b) => $b['discount_reason'] . ($b['table_label'] ? ' (bàn ' . $b['table_label'] . ')' : '');
        $group = function (callable $keep) use ($r, $billNo, $who, $m): string {
            $lines = [];
            foreach ($r['bills'] as $b) if ($keep($b)) $lines[] = $who($b) . ' ' . $billNo($b) . ' -' . $m($b['discount']);
            return $lines ? "\n" . implode("\n", $lines) : '';
        };
        $isOwner = fn($b) => mb_stripos((string)$b['discount_reason'], 'cổ đông') !== false;
        $percents = array_unique(array_map(fn($b) => (int)$b['discount_percent'], array_filter($r['bills'], fn($b) => !$isOwner($b) && (int)$b['discount_percent'] < 100)));
        sort($percents);

        $out = ['Báo cáo doanh thu Ca Tổng ' . date('d/m', strtotime($r['day'])), '', 'DT: ' . $m($r['revenue']), '', 'Tiền trong két: ' . $m($r['opening_cash']), ''];
        foreach ($percents as $p) $out[] = ($p ? "Bill giảm giá $p%:" : 'Bill giảm theo số tiền:') . $group(fn($b) => !$isOwner($b) && (int)$b['discount_percent'] === $p);
        if (!$percents) $out[] = 'Bill giảm giá:';
        $out[] = ''; $out[] = 'Bill giảm giá 100%' . $group(fn($b) => !$isOwner($b) && (int)$b['discount_percent'] === 100);
        $out[] = 'Bill cổ đông:' . $group($isOwner);
        if ($r['cancelled']) { $out[] = 'Bill hủy:'; foreach ($r['cancelled'] as $c) $out[] = $billNo($c) . ' ' . $m($c['total']) . ($c['cancel_reason'] ? ' - ' . $c['cancel_reason'] : ''); }
        $out[] = '';
        $out[] = $r['bank1_name'] . ': ' . $m($r['bank1']);
        $out[] = $r['bank2_name'] . ': ' . ($r['bank2'] ? $m($r['bank2']) : '');
        if ($r['other']) $out[] = 'Khác: ' . $m($r['other']);
        $out[] = ''; $out[] = 'Tiền mặt: ' . $m($r['cash']); $out[] = '';
        $list = fn(string $src) => array_map(fn($e) => $m($e['amount']) . ' ' . $e['description'], array_filter($r['expenses'], fn($e) => $e['source'] === $src));
        $out[] = 'Chi két:' . ($r['chi_ket'] ? ' ' . $m($r['chi_ket']) : ''); array_push($out, ...$list('ket'));
        $out[] = '';
        $out[] = '**Dự phòng: ' . $m($r['reserve']);
        $out[] = 'Chi DP: ' . $m($r['chi_dp']); array_push($out, ...$list('du_phong'));
        $out[] = 'RF TDP: ' . $m($r['refill']);
        $out[] = ''; $out[] = 'Tổng chi: ' . $m($r['total_spent']);
        $out[] = 'Còn lại: ' . $m($r['remain']);
        $out[] = 'Dư: ' . ($r['surplus'] === null ? '' : $m($r['surplus']));
        return implode("\n", $out);
    }
}
