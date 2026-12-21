<?php
declare(strict_types=1);

/** Attendance (chấm công) and monthly payroll (bảng lương). Hours are counted from closed shifts only. */
final class StaffService {
    public function __construct(private PDO $db) {}

    /** The user's shift that has no check-out yet, or null. */
    public function openShift(int $userId): ?array {
        $s = $this->db->prepare('SELECT id, check_in FROM attendance WHERE user_id=? AND check_out IS NULL ORDER BY id DESC LIMIT 1');
        $s->execute([$userId]);
        return $s->fetch() ?: null;
    }

    // ---------- QR + face check-in (only at the store's kiosk) ----------
    // The staff's phone shows a QR that changes every minute; the kiosk scans it, then compares the face
    // with the one registered by the owner. A screenshot of the QR or another person's face is rejected.
    private const QR_SECONDS = 60, FACE_MAX_DISTANCE = 0.5;

    private function secret(): string {
        $s = $this->db->query("SELECT setting_value FROM settings WHERE setting_key='qr_secret'")->fetchColumn();
        if ($s) return $s;
        $s = bin2hex(random_bytes(32));
        $this->db->prepare("INSERT IGNORE INTO settings(setting_key, setting_value) VALUES('qr_secret', ?)")->execute([$s]);
        return (string)$this->db->query("SELECT setting_value FROM settings WHERE setting_key='qr_secret'")->fetchColumn();
    }

    /** "CF1.<user>.<expires>.<signature>" shown as a QR on the staff's own phone. */
    public function qrToken(int $userId): array {
        $exp = time() + self::QR_SECONDS;
        $sig = substr(hash_hmac('sha256', "$userId.$exp", $this->secret()), 0, 32);
        return ['token' => "CF1.$userId.$exp.$sig", 'expires_in' => self::QR_SECONDS];
    }

    private function qrUser(string $token): int {
        if (!preg_match('/^CF1\.(\d+)\.(\d+)\.([0-9a-f]{32})$/', $token, $m)) throw new DomainException('Mã QR không phải mã chấm công CafeFlow.');
        if ((int)$m[2] < time()) throw new DomainException('Mã QR đã hết hạn. Mở lại mã trên điện thoại.');
        if (!hash_equals(substr(hash_hmac('sha256', "$m[1].$m[2]", $this->secret()), 0, 32), $m[3])) throw new DomainException('Mã QR không hợp lệ.');
        return (int)$m[1];
    }

    /** 128 numbers from face-api.js. */
    private static function descriptor(mixed $d): array {
        if (!is_array($d) || count($d) !== 128) throw new DomainException('Không đọc được khuôn mặt. Nhìn thẳng vào camera.');
        return array_map(fn($x) => is_numeric($x) ? round((float)$x, 6) : throw new DomainException('Dữ liệu khuôn mặt không hợp lệ.'), array_values($d));
    }

    private static function photo(string $p): string {
        if (!preg_match('#^data:image/jpeg;base64,[A-Za-z0-9+/=]+$#', $p) || strlen($p) > 300000) throw new DomainException('Ảnh chụp không hợp lệ.');
        return $p;
    }

    public function enrollFace(int $userId, mixed $descriptor, string $photo): void {
        $this->db->prepare('UPDATE users SET face_descriptor=?, face_photo=? WHERE id=?')->execute([json_encode(self::descriptor($descriptor)), self::photo($photo), $userId]);
    }

    /** Find who the QR belongs to, check the face, then check in or out. */
    public function punch(string $qr, mixed $descriptor, string $photo): array {
        $userId = $this->qrUser($qr);
        $s = $this->db->prepare('SELECT full_name, face_descriptor, is_active FROM users WHERE id=?'); $s->execute([$userId]); $u = $s->fetch();
        if (!$u || !(int)$u['is_active']) throw new DomainException('Tài khoản đã bị khóa.');
        if (!$u['face_descriptor']) throw new DomainException($u['full_name'] . ' chưa đăng ký khuôn mặt. Nhờ chủ quán đăng ký.');
        $a = json_decode($u['face_descriptor'], true); $b = self::descriptor($descriptor);
        $distance = round(sqrt(array_sum(array_map(fn($x, $y) => ($x - $y) ** 2, $a, $b))), 3);
        if ($distance > self::FACE_MAX_DISTANCE) throw new DomainException('Khuôn mặt không khớp với ' . $u['full_name'] . '. Không chấm công hộ được.');
        $photo = self::photo($photo);
        $open = $this->openShift($userId);
        if ($open) {
            $this->db->prepare('UPDATE attendance SET check_out=NOW(), out_photo=? WHERE id=?')->execute([$photo, $open['id']]);
            return ['action' => 'out', 'name' => $u['full_name'], 'distance' => $distance, 'time' => date('H:i'), 'late_minutes' => 0, 'late_penalty' => 0];
        }
        // Compare with today's planned shift: late minutes → penalty shown on the payslip right away.
        $s = $this->db->prepare("SELECT id, start_time FROM schedules WHERE user_id=? AND day=CURDATE() AND status='work'"); $s->execute([$userId]); $plan = $s->fetch();
        $late = $plan ? max(0, intdiv(time() - strtotime(date('Y-m-d ') . $plan['start_time']), 60)) : 0;
        $penalty = $this->penalty($late);
        $this->db->prepare('INSERT INTO attendance(user_id, check_in, in_photo, face_match, schedule_id, late_minutes, late_penalty) VALUES(?, NOW(), ?, ?, ?, ?, ?)')
            ->execute([$userId, $photo, $distance, $plan['id'] ?? null, $late, $penalty]);
        return ['action' => 'in', 'name' => $u['full_name'], 'distance' => $distance, 'time' => date('H:i'), 'late_minutes' => $late, 'late_penalty' => $penalty];
    }

    /** Late from late_step_minutes on = one flat fine of late_step_amount (default 50.000 ₫), however late. */
    public function penalty(int $lateMinutes): float {
        $v = $this->db->query("SELECT setting_key, setting_value FROM settings WHERE setting_key IN ('late_step_minutes','late_step_amount')")->fetchAll(PDO::FETCH_KEY_PAIR);
        return $lateMinutes >= max(1, (int)($v['late_step_minutes'] ?? 15)) ? (float)($v['late_step_amount'] ?? 50000) : 0.0;
    }

    // ---------- Weekly schedule (leader plans, everyone sees the board) ----------
    public static function monday(string $day): string {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $day) || !strtotime($day)) throw new DomainException('Ngày không hợp lệ.');
        return date('Y-m-d', strtotime('monday this week', strtotime($day)));
    }

    public function week(string $day): array {
        $from = self::monday($day); $to = date('Y-m-d', strtotime("$from +6 day"));
        $s = $this->db->prepare("SELECT s.id, s.user_id, s.day, TIME_FORMAT(s.start_time,'%H:%i') start_time, TIME_FORMAT(s.end_time,'%H:%i') end_time, s.status, s.note, u.full_name, u.role,
            (SELECT r.type FROM shift_requests r WHERE r.schedule_id=s.id AND r.status='pending' LIMIT 1) pending
            FROM schedules s JOIN users u ON u.id=s.user_id WHERE s.day BETWEEN ? AND ? ORDER BY s.day, s.start_time");
        $s->execute([$from, $to]);
        $people = $this->db->query("SELECT id, full_name, role FROM users WHERE is_active=1 AND role<>'admin' ORDER BY FIELD(role,'manager','cashier','staff'), full_name")->fetchAll();
        return ['from' => $from, 'to' => $to, 'items' => $s->fetchAll(), 'people' => $people];
    }

    public function saveSchedule(array $v, int $editor): void {
        $user = (int)($v['user_id'] ?? 0); $day = (string)($v['day'] ?? ''); $start = (string)($v['start_time'] ?? ''); $end = (string)($v['end_time'] ?? '');
        if ($user < 1) throw new DomainException('Chọn nhân viên.');
        self::monday($day);
        if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $start) || !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $end) || $end === $start) throw new DomainException('Giờ ca không hợp lệ. Ca qua đêm thì giờ kết thúc nhỏ hơn giờ bắt đầu, VD 21:00–05:00.');
        $note = mb_substr(trim((string)($v['note'] ?? '')), 0, 200);
        $id = (int)($v['id'] ?? 0);
        try {
            if ($id) $this->db->prepare("UPDATE schedules SET user_id=?, day=?, start_time=?, end_time=?, note=?, status='work' WHERE id=?")->execute([$user, $day, $start, $end, $note, $id]);
            else $this->db->prepare("INSERT INTO schedules(user_id, day, start_time, end_time, note, created_by) VALUES(?,?,?,?,?,?)")->execute([$user, $day, $start, $end, $note, $editor]);
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') throw new DomainException('Người này đã có ca trong ngày đó.');
            throw $e;
        }
    }

    public function deleteSchedule(int $id): void {
        $this->db->prepare('DELETE FROM schedules WHERE id=?')->execute([$id]);
    }

    /** Copy last week's plan into the week of $day (days already planned are kept). */
    public function copyWeek(string $day, int $editor): int {
        $from = self::monday($day);
        $s = $this->db->prepare("INSERT IGNORE INTO schedules(user_id, day, start_time, end_time, note, created_by)
            SELECT s.user_id, DATE_ADD(s.day, INTERVAL 7 DAY), s.start_time, s.end_time, s.note, ? FROM schedules s JOIN users u ON u.id=s.user_id
            WHERE u.is_active=1 AND s.status='work' AND s.day BETWEEN DATE_SUB(?, INTERVAL 7 DAY) AND DATE_SUB(?, INTERVAL 1 DAY)");
        $s->execute([$editor, $from, $from]);
        return $s->rowCount();
    }

    // ---------- Shift swap / day-off requests (leader approves) ----------
    public function requests(?int $userId = null): array {
        $s = $this->db->prepare("SELECT r.id, r.schedule_id, r.user_id, r.type, r.to_user_id, r.reason, r.status, r.created_at, r.decided_at,
            u.full_name, t.full_name to_name, d.full_name decided_name, s.day, TIME_FORMAT(s.start_time,'%H:%i') start_time, TIME_FORMAT(s.end_time,'%H:%i') end_time
            FROM shift_requests r JOIN schedules s ON s.id=r.schedule_id JOIN users u ON u.id=r.user_id
            LEFT JOIN users t ON t.id=r.to_user_id LEFT JOIN users d ON d.id=r.decided_by
            WHERE " . ($userId ? '(r.user_id=? OR r.to_user_id=?)' : '1=1') . " ORDER BY r.status='pending' DESC, r.id DESC LIMIT 100");
        $s->execute($userId ? [$userId, $userId] : []);
        return $s->fetchAll();
    }

    public function createRequest(int $me, int $scheduleId, string $type, ?int $toUser, string $reason): void {
        $s = $this->db->prepare("SELECT * FROM schedules WHERE id=? AND user_id=? AND status='work' AND day>=CURDATE()"); $s->execute([$scheduleId, $me]); $plan = $s->fetch();
        if (!$plan) throw new DomainException('Chỉ xin đổi / off được ca sắp tới của chính bạn.');
        if (!in_array($type, ['off', 'swap'], true)) throw new DomainException('Loại đơn không hợp lệ.');
        if (trim($reason) === '') throw new DomainException('Nhập lý do.');
        if ($type === 'swap') {
            if (!$toUser || $toUser === $me) throw new DomainException('Chọn người nhận ca.');
            $this->free($toUser, $plan['day']);
        }
        $s = $this->db->prepare("SELECT 1 FROM shift_requests WHERE schedule_id=? AND status='pending'"); $s->execute([$scheduleId]);
        if ($s->fetchColumn()) throw new DomainException('Ca này đã có đơn đang chờ duyệt.');
        $this->db->prepare('INSERT INTO shift_requests(schedule_id, user_id, type, to_user_id, reason) VALUES(?,?,?,?,?)')
            ->execute([$scheduleId, $me, $type, $type === 'swap' ? $toUser : null, mb_substr(trim($reason), 0, 300)]);
    }

    public function cancelRequest(int $me, int $id): void {
        $s = $this->db->prepare("UPDATE shift_requests SET status='cancelled' WHERE id=? AND user_id=? AND status='pending'"); $s->execute([$id, $me]);
        if (!$s->rowCount()) throw new DomainException('Không hủy được đơn này.');
    }

    /** Approve: day off → shift marked off; swap → shift moves to the colleague. */
    public function decide(int $id, bool $approve, int $lead): void {
        $this->db->beginTransaction();
        try {
            $s = $this->db->prepare("SELECT r.*, s.day FROM shift_requests r JOIN schedules s ON s.id=r.schedule_id WHERE r.id=? AND r.status='pending' FOR UPDATE");
            $s->execute([$id]); $r = $s->fetch();
            if (!$r) throw new DomainException('Đơn đã được xử lý.');
            if ($approve && $r['type'] === 'off') $this->db->prepare("UPDATE schedules SET status='off' WHERE id=?")->execute([$r['schedule_id']]);
            if ($approve && $r['type'] === 'swap') { $this->free((int)$r['to_user_id'], $r['day']); $this->db->prepare('UPDATE schedules SET user_id=? WHERE id=?')->execute([$r['to_user_id'], $r['schedule_id']]); }
            $this->db->prepare('UPDATE shift_requests SET status=?, decided_by=?, decided_at=NOW() WHERE id=?')->execute([$approve ? 'approved' : 'rejected', $lead, $id]);
            $this->db->commit();
        } catch (Throwable $e) { $this->db->rollBack(); throw $e; }
    }

    private function free(int $userId, string $day): void {
        $s = $this->db->prepare("SELECT u.full_name, (SELECT COUNT(*) FROM schedules s WHERE s.user_id=u.id AND s.day=?) busy FROM users u WHERE u.id=? AND u.is_active=1");
        $s->execute([$day, $userId]); $u = $s->fetch();
        if (!$u) throw new DomainException('Người nhận ca không tồn tại.');
        if ($u['busy']) throw new DomainException($u['full_name'] . ' đã có ca ngày đó.');
    }

    public function shiftPhotos(int $id): array {
        $s = $this->db->prepare('SELECT a.in_photo, a.out_photo, u.face_photo FROM attendance a JOIN users u ON u.id=a.user_id WHERE a.id=?'); $s->execute([$id]);
        return $s->fetch() ?: throw new DomainException('Không tìm thấy ca làm.');
    }

    /** Shifts of one month; $userId = null for everyone. Open shifts count up to now (max 16 h). */
    public function shifts(string $month, ?int $userId = null): array {
        [$from, $to] = self::range($month);
        $sql = 'SELECT a.id, a.user_id, u.full_name, a.check_in, a.check_out, a.note, a.face_match, a.in_photo IS NOT NULL has_photo, a.late_minutes, a.late_penalty, a.missed, a.fine,
                ROUND(LEAST(TIMESTAMPDIFF(MINUTE, a.check_in, COALESCE(a.check_out, NOW())), 960) / 60, 2) hours
                FROM attendance a JOIN users u ON u.id = a.user_id
                WHERE a.check_in >= ? AND a.check_in < ?' . ($userId ? ' AND a.user_id = ?' : '') . ' ORDER BY a.check_in DESC';
        $s = $this->db->prepare($sql);
        $s->execute($userId ? [$from, $to, $userId] : [$from, $to]);
        return $s->fetchAll();
    }

    /** Who is on shift right now. */
    public function onShift(): array {
        return $this->db->query('SELECT u.id, u.full_name, u.role, a.check_in FROM attendance a JOIN users u ON u.id = a.user_id
            WHERE a.check_out IS NULL ORDER BY a.check_in')->fetchAll();
    }

    /**
     * Leader adds or corrects a shift. It is matched to that day's planned shift, lateness is recomputed,
     * "missed" = forgot to punch in or out (flat fine), "fine" = any other fine the leader sets (e.g. no-show).
     */
    public function saveShift(array $v, int $editor): void {
        $id = (int)($v['id'] ?? 0);
        $user = (int)($v['user_id'] ?? 0);
        $in = self::dateTime((string)($v['check_in'] ?? ''));
        $out = trim((string)($v['check_out'] ?? '')) === '' ? null : self::dateTime((string)$v['check_out']);
        if ($user < 1) throw new DomainException('Chọn nhân viên.');
        if ($out !== null && strtotime($out) < strtotime($in)) throw new DomainException('Giờ ra phải sau giờ vào.');
        if ($out !== null && strtotime($out) - strtotime($in) > 16 * 3600) throw new DomainException('Một ca không được dài quá 16 giờ.');
        $fine = (float)($v['fine'] ?? 0);
        if ($fine < 0) throw new DomainException('Tiền phạt không hợp lệ.');
        $note = mb_substr(trim((string)($v['note'] ?? '')), 0, 300);
        // Planned shift: same day, or the day before when someone checks in after midnight.
        $s = $this->db->prepare("SELECT id, day, start_time FROM schedules WHERE user_id=? AND status='work' AND day IN (?, ?) ORDER BY day DESC");
        $s->execute([$user, substr($in, 0, 10), date('Y-m-d', strtotime($in) - 86400)]);
        $plan = null;
        foreach ($s->fetchAll() as $p) { $late = (strtotime($in) - strtotime("{$p['day']} {$p['start_time']}")) / 60; if ($late > -180 && $late < 600) { $plan = $p; break; } }
        $late = $plan ? max(0, intdiv(strtotime($in) - strtotime("{$plan['day']} {$plan['start_time']}"), 60)) : 0;
        if (!empty($v['excused'])) $late = 0; // leader allowed this person to come late
        $row = [$user, $in, $out, $note, $editor, $plan['id'] ?? null, $late, $this->penalty($late), empty($v['missed']) ? 0 : 1, $fine];
        if ($id) $this->db->prepare('UPDATE attendance SET user_id=?, check_in=?, check_out=?, note=?, edited_by=?, schedule_id=?, late_minutes=?, late_penalty=?, missed=?, fine=? WHERE id=?')->execute([...$row, $id]);
        else $this->db->prepare('INSERT INTO attendance(user_id, check_in, check_out, note, edited_by, schedule_id, late_minutes, late_penalty, missed, fine) VALUES(?,?,?,?,?,?,?,?,?,?)')->execute($row);
    }

    public function deleteShift(int $id): void {
        $this->db->prepare('DELETE FROM attendance WHERE id=?')->execute([$id]);
    }

    /** Pay rules (Cài đặt → Lương). */
    public function rules(): array {
        $r = ['pay_rate_day' => 25000, 'pay_rate_eve' => 27000, 'pay_rate_night' => 32000, 'allowance_day' => 20000, 'allowance_min_hours' => 6,
              'full_base' => 6500000, 'full_days' => 26, 'full_allowance_days' => 30, 'ot_multiplier' => 2, 'late_step_minutes' => 15, 'late_step_amount' => 50000];
        foreach ($this->db->query('SELECT setting_key, setting_value FROM settings') as $s)
            if (isset($r[$s['setting_key']]) && is_numeric($s['setting_value'])) $r[$s['setting_key']] = (float)$s['setting_value'];
        return $r;
    }

    /** Minutes of [a, b) in each pay band: day 05–19h, eve 19–23h, night 23–05h. */
    public static function bands(int $a, int $b): array {
        $m = ['day' => 0.0, 'eve' => 0.0, 'night' => 0.0];
        while ($a < $b) {
            $h = (int)date('G', $a); $d = strtotime(date('Y-m-d', $a));
            [$band, $next] = $h < 5 ? ['night', $d + 5 * 3600] : ($h < 19 ? ['day', $d + 19 * 3600] : ($h < 23 ? ['eve', $d + 23 * 3600] : ['night', $d + 29 * 3600]));
            $end = min($b, $next); $m[$band] += ($end - $a) / 60; $a = $end;
        }
        return $m;
    }

    /** Paid time of one shift: inside the planned shift only (coming early / staying late counts only as approved OT), max 16 h. */
    private static function worked(array $a, int $now): array {
        $in = strtotime($a['check_in']); $out = min($a['check_out'] ? strtotime($a['check_out']) : $now, $in + 16 * 3600);
        if ($a['plan_day']) {
            $ps = strtotime("{$a['plan_day']} {$a['start_time']}"); $pe = strtotime("{$a['plan_day']} {$a['end_time']}");
            if ($pe <= $ps) $pe += 86400; // overnight shift
            $in = max($in, $ps); $out = min($out, $pe);
        }
        return [$in, max($in, $out)];
    }

    /**
     * Pay of one month, real time (the shift in progress counts up to now).
     * Part-time: paid hours × band rate. Full-time: base salary × công / full_days.
     * Công: a day with ≥ allowance_min_hours = 1, shorter = 0.5. Allowance: allowance_day per such day
     * (full-time: allowance_day × full_allowance_days, pro rata to công). Approved OT: band rate × ot_multiplier.
     * Net = salary + allowance + OT + bonus + extra allowance − deduction − late penalty.
     */
    public function payroll(string $month, ?int $userId = null, bool $detail = false): array {
        [$from, $to] = self::range($month); $R = $this->rules(); $now = time();
        $rate = ['day' => $R['pay_rate_day'], 'eve' => $R['pay_rate_eve'], 'night' => $R['pay_rate_night']];
        $money = fn(array $b, float $x = 1) => ($b['day'] * $rate['day'] + $b['eve'] * $rate['eve'] + $b['night'] * $rate['night']) / 60 * $x;
        $q = function (string $sql, array $p): array { $s = $this->db->prepare($sql); $s->execute($p); return $s->fetchAll(); };
        $one = $userId ? ' AND %s = ' . (int)$userId : '';
        $users = $q("SELECT u.id user_id, u.full_name, u.username, u.role, u.is_active, u.pay_type, u.base_salary,
                COALESCE(p.bonus,0) bonus, COALESCE(p.allowance,0) extra_allowance, COALESCE(p.deduction,0) deduction, COALESCE(p.note,'') note
                FROM users u LEFT JOIN payroll_adjustments p ON p.user_id=u.id AND p.month=? WHERE 1=1" . sprintf($one, 'u.id') . ' ORDER BY u.full_name', [$month]);
        $shifts = $q("SELECT a.id, a.user_id, a.check_in, a.check_out, a.late_minutes, a.late_penalty, a.missed, a.fine, a.note,
                s.day plan_day, TIME_FORMAT(s.start_time,'%H:%i') start_time, TIME_FORMAT(s.end_time,'%H:%i') end_time
                FROM attendance a LEFT JOIN schedules s ON s.id=a.schedule_id WHERE a.check_in>=? AND a.check_in<?" . sprintf($one, 'a.user_id') . ' ORDER BY a.check_in', [$from, $to]);
        $ots = $q("SELECT id, user_id, start_at, minutes, reason FROM overtime WHERE status='approved' AND start_at>=? AND start_at<?" . sprintf($one, 'user_id') . ' ORDER BY start_at', [$from, $to]);

        $by = [];
        foreach ($users as $u) $by[$u['user_id']] = $u + ['days' => 0, 'cong' => 0, 'hours' => 0.0, 'hours_day' => 0.0, 'hours_eve' => 0.0, 'hours_night' => 0.0,
            'salary' => 0, 'allowance' => 0, 'ot_hours' => 0.0, 'ot_pay' => 0.0, 'penalty' => 0.0, 'late_count' => 0, 'missed_count' => 0, 'late_minutes' => 0, 'working' => 0,
            'shifts' => [], 'overtime' => [], '_pay' => 0.0, '_day' => []];
        foreach ($shifts as $a) {
            $id = $a['user_id']; [$x, $y] = self::worked($a, $now); $b = self::bands($x, $y); $h = ($y - $x) / 3600;
            $day = $a['plan_day'] ?: substr($a['check_in'], 0, 10);
            $by[$id]['_day'][$day] = ($by[$id]['_day'][$day] ?? 0) + $h;
            foreach ($b as $k => $v) $by[$id]["hours_$k"] += $v / 60;
            $by[$id]['hours'] += $h; $by[$id]['_pay'] += $money($b);
            // Forgot to punch: flagged by the leader, or still open 16 h after check-in.
            $missed = (int)$a['missed'] || (!$a['check_out'] && $now - strtotime($a['check_in']) > 16 * 3600);
            $fines = (float)$a['late_penalty'] + ($missed ? $R['late_step_amount'] : 0) + (float)$a['fine'];
            $by[$id]['penalty'] += $fines; $by[$id]['late_count'] += (int)($a['late_minutes'] > 0); $by[$id]['missed_count'] = ($by[$id]['missed_count'] ?? 0) + (int)$missed;
            $by[$id]['late_minutes'] += (int)$a['late_minutes']; $by[$id]['working'] += (int)!$a['check_out'];
            if ($detail) $by[$id]['shifts'][] = ['id' => $a['id'], 'day' => $day, 'check_in' => $a['check_in'], 'check_out' => $a['check_out'],
                'plan' => $a['plan_day'] ? "{$a['start_time']}–{$a['end_time']}" : null, 'paid' => $y > $x ? date('H:i', $x) . '–' . date('H:i', $y) : null,
                'hours' => round($h, 2), 'day_h' => round($b['day'] / 60, 2), 'eve_h' => round($b['eve'] / 60, 2), 'night_h' => round($b['night'] / 60, 2),
                'pay' => round($money($b)), 'late_minutes' => (int)$a['late_minutes'], 'late_penalty' => $fines, 'missed' => (int)$missed, 'fine' => (float)$a['fine'], 'note' => $a['note']];
        }
        foreach ($ots as $o) {
            $x = strtotime($o['start_at']); $b = self::bands($x, $x + $o['minutes'] * 60); $pay = $money($b, $R['ot_multiplier']);
            $by[$o['user_id']]['ot_hours'] += $o['minutes'] / 60; $by[$o['user_id']]['ot_pay'] += $pay;
            if ($detail) $by[$o['user_id']]['overtime'][] = $o + ['pay' => round($pay)];
        }

        $out = [];
        foreach ($by as $r) {
            $full = $r['pay_type'] === 'full'; $min = $R['allowance_min_hours'];
            $r['days'] = count($r['_day']);
            $r['cong'] = array_sum(array_map(fn($h) => $h >= $min ? 1 : ($h > 0 ? 0.5 : 0), $r['_day']));
            $long = count(array_filter($r['_day'], fn($h) => $h >= $min));
            $base = (float)$r['base_salary'] ?: $R['full_base'];
            $r['salary'] = round($full ? $base * $r['cong'] / $R['full_days'] : $r['_pay']);
            $r['allowance'] = round($full ? $R['allowance_day'] * $R['full_allowance_days'] * min($r['cong'], $R['full_days']) / $R['full_days'] : $R['allowance_day'] * $long);
            foreach (['hours', 'hours_day', 'hours_eve', 'hours_night', 'ot_hours'] as $k) $r[$k] = round($r[$k], 2);
            $r['ot_pay'] = round($r['ot_pay']);
            $r['gross'] = $r['salary'] + $r['allowance'] + $r['ot_pay'] + (float)$r['bonus'] + (float)$r['extra_allowance'];
            $r['net'] = $r['gross'] - (float)$r['deduction'] - $r['penalty'];
            $r['base'] = $r['salary']; // older app versions
            $r['hourly_rate'] = $full ? round($base / $R['full_days'] / 8) : $R['pay_rate_day'];
            $r['base_salary'] = $full ? $base : 0;
            unset($r['_pay'], $r['_day']);
            if (!$detail) unset($r['shifts'], $r['overtime']);
            if (!$userId && !($r['is_active'] && $r['role'] !== 'admin') && $r['hours'] == 0) continue;
            $out[] = $r;
        }
        return $out;
    }

    /** One employee's payslip with every shift and approved OT. */
    public function payslip(string $month, int $userId): array {
        $r = $this->payroll($month, $userId, true)[0] ?? throw new DomainException('Không tìm thấy nhân viên.');
        return ['row' => $r, 'rules' => $this->rules()];
    }

    public function saveAdjustment(int $userId, string $month, float $bonus, float $allowance, float $deduction, string $note): void {
        self::range($month);
        if ($bonus < 0 || $deduction < 0 || $allowance < 0) throw new DomainException('Thưởng, phụ cấp và khấu trừ phải ≥ 0.');
        $this->db->prepare('INSERT INTO payroll_adjustments(user_id, month, bonus, allowance, deduction, note) VALUES(?,?,?,?,?,?)
            ON DUPLICATE KEY UPDATE bonus=VALUES(bonus), allowance=VALUES(allowance), deduction=VALUES(deduction), note=VALUES(note)')
            ->execute([$userId, $month, $bonus, $allowance, $deduction, mb_substr(trim($note), 0, 300)]);
    }

    // ---------- Overtime: staff ask, a leader approves (a leader's own entry is approved at once) ----------
    public function overtime(string $month, ?int $userId = null): array {
        [$from, $to] = self::range($month);
        $s = $this->db->prepare('SELECT o.*, u.full_name, d.full_name decided_name FROM overtime o JOIN users u ON u.id=o.user_id LEFT JOIN users d ON d.id=o.decided_by
            WHERE o.start_at>=? AND o.start_at<?' . ($userId ? ' AND o.user_id=' . (int)$userId : '') . " ORDER BY o.status='pending' DESC, o.start_at DESC");
        $s->execute([$from, $to]);
        return $s->fetchAll();
    }

    public function createOvertime(int $me, bool $lead, array $v): void {
        $user = $lead ? (int)($v['user_id'] ?? 0) : $me;
        $start = self::dateTime((string)($v['start_at'] ?? '')); $min = (int)($v['minutes'] ?? 0); $reason = mb_substr(trim((string)($v['reason'] ?? '')), 0, 300);
        if ($user < 1) throw new DomainException('Chọn nhân viên.');
        if ($min < 15 || $min > 480) throw new DomainException('OT từ 15 phút đến 8 giờ.');
        if ($reason === '') throw new DomainException('Nhập lý do tăng ca.');
        $this->db->prepare('INSERT INTO overtime(user_id, start_at, minutes, reason, status, created_by, decided_by, decided_at) VALUES(?,?,?,?,?,?,?,?)')
            ->execute([$user, $start, $min, $reason, $lead ? 'approved' : 'pending', $me, $lead ? $me : null, $lead ? date('Y-m-d H:i:s') : null]);
    }

    public function decideOvertime(int $id, bool $approve, int $lead): void {
        $s = $this->db->prepare("UPDATE overtime SET status=?, decided_by=?, decided_at=NOW() WHERE id=? AND status='pending'");
        $s->execute([$approve ? 'approved' : 'rejected', $lead, $id]);
        if (!$s->rowCount()) throw new DomainException('Đơn OT đã được xử lý.');
    }

    public function cancelOvertime(int $me, int $id): void {
        $s = $this->db->prepare("UPDATE overtime SET status='cancelled' WHERE id=? AND user_id=? AND status='pending'"); $s->execute([$id, $me]);
        if (!$s->rowCount()) throw new DomainException('Không hủy được đơn OT này.');
    }

    /** Excel: payroll with every part of the pay, every shift split by band, and approved OT. */
    public function exportPayroll(string $month, string $storeName): string {
        $roles = ['admin' => 'Chủ quán', 'manager' => 'Leader', 'cashier' => 'Thu ngân', 'staff' => 'Nhân viên'];
        $R = $this->rules(); [$y, $m] = explode('-', $month);
        $rows = $this->payroll($month, null, true);
        $pay = [["BẢNG LƯƠNG THÁNG $m/$y — $storeName"],
            [sprintf('Part-time: 05–19h %s ₫/h · 19–23h %s ₫/h · 23–05h %s ₫/h. Full-time: %s ₫ / %d công. Phụ cấp %s ₫/ngày (ca ≥ %d giờ; full-time tính %d công). OT ×%s, phải được leader duyệt.',
                number_format($R['pay_rate_day'], 0, ',', '.'), number_format($R['pay_rate_eve'], 0, ',', '.'), number_format($R['pay_rate_night'], 0, ',', '.'),
                number_format($R['full_base'], 0, ',', '.'), $R['full_days'], number_format($R['allowance_day'], 0, ',', '.'), $R['allowance_min_hours'], $R['full_allowance_days'], $R['ot_multiplier'])],
            ['STT', 'Họ tên', 'Vai trò', 'Hình thức', 'Ngày làm', 'Công', 'Giờ 05–19h', 'Giờ 19–23h', 'Giờ 23–05h', 'Tổng giờ', 'Lương chính', 'Phụ cấp', 'Giờ OT', 'Tiền OT',
             'Thưởng', 'Phụ cấp thêm', 'Khấu trừ', 'Đi trễ (lần)', 'Phạt trễ', 'Tổng thu nhập', 'Thực lĩnh', 'Ghi chú']];
        $sum = array_fill(0, 22, 0.0);
        foreach ($rows as $k => $r) {
            $line = [$k + 1, $r['full_name'], $roles[$r['role']] ?? $r['role'], $r['pay_type'] === 'full' ? 'Full-time' : 'Part-time', $r['days'], $r['cong'],
                $r['hours_day'], $r['hours_eve'], $r['hours_night'], $r['hours'], $r['salary'], $r['allowance'], $r['ot_hours'], $r['ot_pay'],
                (float)$r['bonus'], (float)$r['extra_allowance'], (float)$r['deduction'], $r['late_count'], $r['penalty'], $r['gross'], $r['net'], $r['note']];
            foreach ([9, 10, 11, 13, 14, 15, 16, 18, 19, 20] as $c) $sum[$c] += $line[$c];
            $pay[] = $line;
        }
        $total = ['', 'TỔNG CỘNG', '', '', '', '', '', '', '', $sum[9], $sum[10], $sum[11], '', $sum[13], $sum[14], $sum[15], $sum[16], '', $sum[18], $sum[19], $sum[20], ''];
        $pay[] = $total;

        $shifts = [['Nhân viên', 'Ngày', 'Ca xếp', 'Giờ vào', 'Giờ ra', 'Giờ tính lương', 'Giờ 05–19h', 'Giờ 19–23h', 'Giờ 23–05h', 'Tổng giờ', 'Tiền theo giờ', 'Trễ (phút)', 'Phạt', 'Ghi chú']];
        $ot = [['Nhân viên', 'Bắt đầu', 'Số phút', 'Lý do', 'Tiền OT']];
        foreach ($rows as $r) {
            foreach ($r['shifts'] as $s) $shifts[] = [$r['full_name'], $s['day'], $s['plan'] ?? '—', substr($s['check_in'], 11, 5), $s['check_out'] ? substr($s['check_out'], 11, 5) : 'Chưa ra ca',
                $s['paid'] ?? '—', $s['day_h'], $s['eve_h'], $s['night_h'], $s['hours'], $r['pay_type'] === 'full' ? '—' : $s['pay'], $s['late_minutes'], $s['late_penalty'], (string)$s['note']];
            foreach ($r['overtime'] as $o) $ot[] = [$r['full_name'], substr($o['start_at'], 0, 16), (int)$o['minutes'], $o['reason'], $o['pay']];
        }
        return Xlsx::build([
            ['Bảng lương', $pay, [0, 2, count($pay) - 1], [5, 24, 11, 11, 9, 7, 10, 10, 10, 9, 14, 12, 8, 12, 12, 12, 12, 10, 12, 15, 15, 26]],
            ['Chấm công', $shifts, [0], [24, 11, 12, 9, 10, 13, 10, 10, 10, 9, 13, 9, 11, 28]],
            ['Tăng ca (OT)', $ot, [0], [24, 17, 9, 36, 13]],
        ]);
    }

    /** "YYYY-MM" → [first day, first day of next month]. */
    public static function range(string $month): array {
        if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) throw new DomainException('Tháng không hợp lệ (YYYY-MM).');
        return ["$month-01 00:00:00", date('Y-m-01 00:00:00', strtotime("$month-01 +1 month"))];
    }

    private static function dateTime(string $v): string {
        $t = strtotime(str_replace('T', ' ', trim($v)));
        if ($t === false || !preg_match('/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/', trim($v))) throw new DomainException('Thời gian không hợp lệ.');
        return date('Y-m-d H:i:s', $t);
    }
}
