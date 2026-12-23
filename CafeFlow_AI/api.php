<?php
declare(strict_types=1);
require __DIR__.'/app/bootstrap.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function respond(mixed $data,int $code=200):never { http_response_code($code); echo json_encode($data,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR); exit; }
function body():array { $raw=file_get_contents('php://input'); $data=json_decode($raw?:'{}',true); if(!is_array($data))throw new DomainException('JSON không hợp lệ.'); return $data; }
function reqstr(array $b,string $key):string {return trim((string)($b[$key]??''));}
function numeric(array $b,string $key,float $min=0):float {$v=$b[$key]??null;if(!is_numeric($v)||!is_finite((float)$v)||(float)$v<$min)throw new DomainException("Giá trị $key không hợp lệ.");return (float)$v;}
function optnum(array $b,string $key):?float {$v=$b[$key]??null;if($v===null||$v==='')return null;if(!is_numeric($v)||!is_finite((float)$v)||(float)$v<0)throw new DomainException("Giá trị $key không hợp lệ.");return (float)$v;}
function ident(mixed $v):int {$id=filter_var($v,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);if(!$id)throw new DomainException('Mã bản ghi không hợp lệ.');return (int)$id;}
function guard(string $method):void {if($_SERVER['REQUEST_METHOD']!==$method)respond(['error'=>'Sai phương thức HTTP'],405);}
function roles(array $allowed):void {if(!in_array(Auth::user()['role']??'', $allowed,true))respond(['error'=>'Bạn không có quyền thực hiện thao tác này.'],403);}
function validDate(string $d):bool {return (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/',$d);}

// CORS: only the Flutter app / local dev origins listed here, plus CORS_ORIGINS from .env (comma separated).
// The Flutter app on Android/iOS sends no Origin header, so it is unaffected; this matters for Flutter web/dev.
$origin=(string)($_SERVER['HTTP_ORIGIN']??'');
$allowed=array_filter(array_map('trim',explode(',',(string)getenv('CORS_ORIGINS'))));
if($origin!==''&&(in_array($origin,$allowed,true)||preg_match('#^https?://(localhost|127\.0\.0\.1)(:\d+)?$#',$origin))){
    header('Access-Control-Allow-Origin: '.$origin);header('Vary: Origin');
    header('Access-Control-Allow-Headers: Authorization, Content-Type, X-CSRF-Token');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');header('Access-Control-Max-Age: 600');
}
if(($_SERVER['REQUEST_METHOD']??'')==='OPTIONS'){http_response_code(204);exit;}

$action=(string)($_GET['action']??'bootstrap');
try {
    // Mobile app: "Authorization: Bearer <token>" replaces the session cookie and CSRF token.
    $authz=(string)($_SERVER['HTTP_AUTHORIZATION']??$_SERVER['REDIRECT_HTTP_AUTHORIZATION']??'');
    $bearer=preg_match('/^Bearer\s+(\S+)$/i',$authz,$m)?$m[1]:null;
    if($bearer!==null&&!Auth::useToken($bearer)&&!in_array($action,['login','token_login'],true))respond(['error'=>'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'],401);

    if($action==='login') {
       guard('POST');$b=body();$login=Auth::login(reqstr($b,'username'),reqstr($b,'password'));
       if(!$login)respond(['error'=>'Sai tài khoản hoặc mật khẩu.'],401);
       respond(['user'=>Auth::user(),'csrf'=>csrf()]);
    }
    if($action==='token_login') {
       guard('POST');$b=body();$r=Auth::issueToken(reqstr($b,'username'),reqstr($b,'password'),reqstr($b,'device'));
       if(!$r)respond(['error'=>'Sai tài khoản hoặc mật khẩu.'],401);
       respond($r);
    }
    if($action==='bootstrap') respond(['user'=>Auth::user(),'csrf'=>csrf()]);
    if(!Auth::user())respond(['error'=>'Vui lòng đăng nhập.'],401);
    if($_SERVER['REQUEST_METHOD']!=='GET' && !Auth::viaToken()) {
        if(!hash_equals(csrf(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')))respond(['error'=>'Phiên bảo mật hết hạn. Tải lại trang.'],419);
    }
    if($action==='logout') {guard('POST');Auth::logout();respond(['ok'=>true]);}
    $db=Database::get();
    // Refresh account status and role on every authorized request.
    $check=$db->prepare('SELECT id,username,full_name,role,is_active FROM users WHERE id=?');
    $check->execute([(int)Auth::user()['id']]);
    $current=$check->fetch();
    if(!$current || !(int)$current['is_active']) { Auth::logout(); respond(['error'=>'Tài khoản đã bị khóa hoặc không tồn tại.'],401); }
    unset($current['is_active']);
    Auth::refresh($current);
    $me=(int)$current['id'];
    $svc=new CafeService($db);
    $staff=new StaffService($db);
    // Roles: admin = Chủ quán (everything), manager = Leader (whole store, no secrets), cashier = Thu ngân (sells, own work),
    // staff = Nhân viên (menu, schedule board, own hours and own pay only).
    $LEAD=['admin','manager'];$OWNER=['admin'];$ROLES=['admin','manager','cashier','staff'];
    $owner=$current['role']==='admin';$cashier=!in_array($current['role'],$LEAD,true); // $cashier = sees only own data
    $STAFF_CAN=['me','menu','attendance','my_qr','payroll','schedule','requests','request_create','request_cancel','password_change','settings','payslip','overtime','overtime_create','overtime_cancel'];
    if($current['role']==='staff'&&!in_array($action,$STAFF_CAN,true))respond(['error'=>'Bạn không có quyền thực hiện thao tác này.'],403);
    // Secrets (cost, profit) are removed for everyone except the owner.
    $hide=function(array $rows,array $keys)use($owner):array{if(!$owner)foreach($rows as &$r)foreach($keys as $k)unset($r[$k]);return $rows;};
    // A leader may not touch owner accounts or make anyone an owner.
    $guardTeam=function(?int $target,?string $role)use($owner,$db):void{if($owner)return;
        if($role==='admin')throw new DomainException('Chỉ chủ quán mới cấp được quyền chủ quán.');
        if($target){$s=$db->prepare('SELECT role FROM users WHERE id=?');$s->execute([$target]);if($s->fetchColumn()==='admin')throw new DomainException('Leader không sửa được tài khoản chủ quán.');}};
    // Leaders edit ingredients without seeing costs: keep the stored cost.
    $costOf=function(int $id)use($db):float{if(!$id)return 0.0;$s=$db->prepare('SELECT unit_cost FROM ingredients WHERE id=?');$s->execute([$id]);return (float)$s->fetchColumn();};
    $month=(string)($_GET['month']??date('Y-m'));
    $day=(string)($_GET['day']??date('Y-m-d'));if(!validDate($day))throw new DomainException('Ngày không hợp lệ.');
    $insight=new InsightService($db,$owner,!$cashier);
    $daily=new DailyService($db,$svc->settings());
    switch($action) {
        case 'me':respond(['user'=>$current,'settings'=>$svc->settings()]);
        case 'overview':
            $stats=$svc->dashboard($cashier?$me:null);$stats['scope']=$cashier?'mine':'store';
            $stats['gross_profit_today']=$owner?$db->query("SELECT COALESCE(SUM(total-estimated_cost),0) FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at)=CURDATE()")->fetchColumn():null;
            $stats['top_items']=$db->query("SELECT oi.item_name, SUM(oi.quantity) qty FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='paid' AND o.payment_method<>'sandbox' GROUP BY oi.item_name ORDER BY qty DESC LIMIT 5")->fetchAll();
            $stats['recent']=$hide($stats['recent'],['estimated_cost']);
            $stats['on_shift']=$cashier?[]:$staff->onShift();
            $stats['my_shift']=$staff->openShift($me);
            respond(['stats'=>$stats]);
        case 'tables':
            // last_order_at = latest paid order today at that table (hint that guests may still be there).
            respond(['items'=>$db->query("SELECT t.*,(SELECT MAX(o.created_at) FROM orders o WHERE o.table_label=t.name AND o.status='paid' AND o.payment_method<>'sandbox' AND DATE(o.created_at)=CURDATE()) last_order_at FROM cafe_tables t ORDER BY t.area,t.name")->fetchAll()]);
        case 'table_save':
            guard('POST');roles($LEAD);$b=body();$name=reqstr($b,'name');$area=reqstr($b,'area')?:'Trong nhà';$seats=(int)($b['seats']??4);
            if($name===''||mb_strlen($name)>30||mb_strlen($area)>60||$seats<1||$seats>30)throw new DomainException('Tên bàn, khu vực hoặc số ghế không hợp lệ.');
            $id=(int)($b['id']??0);
            if($id)$db->prepare('UPDATE cafe_tables SET name=?,area=?,seats=?,is_active=? WHERE id=?')->execute([$name,$area,$seats,empty($b['is_active'])?0:1,$id]);
            else $db->prepare('INSERT INTO cafe_tables(name,area,seats) VALUES(?,?,?)')->execute([$name,$area,$seats]);
            respond(['ok'=>true]);
        case 'table_delete':
            guard('POST');roles($LEAD);$db->prepare('DELETE FROM cafe_tables WHERE id=?')->execute([ident(body()['id']??null)]);respond(['ok'=>true]);
        case 'attendance':
            // Own shifts; leader/owner may ask for everyone with all=1.
            $all=!$cashier&&!empty($_GET['all']);
            respond(['open'=>$staff->openShift($me),'items'=>$staff->shifts($month,$all?null:$me),'on_shift'=>$cashier?[]:$staff->onShift()]);
        // Check-in only at the store kiosk: personal QR (changes every minute) + face check.
        case 'my_qr':respond($staff->qrToken($me));
        case 'kiosk_punch':guard('POST');roles($LEAD);$b=body();respond($staff->punch(reqstr($b,'qr'),$b['descriptor']??null,reqstr($b,'photo')));
        case 'face_enroll':guard('POST');roles($LEAD);$b=body();$staff->enrollFace(ident($b['user_id']??null),$b['descriptor']??null,reqstr($b,'photo'));respond(['ok'=>true]);
        case 'shift_photos':roles($LEAD);respond($staff->shiftPhotos(ident($_GET['id']??null)));
        case 'attendance_save':guard('POST');roles($LEAD);$staff->saveShift(body(),$me);respond(['ok'=>true]);
        case 'attendance_delete':guard('POST');roles($LEAD);$staff->deleteShift(ident(body()['id']??null));respond(['ok'=>true]);
        case 'penalty_waive':guard('POST');roles($LEAD);$db->prepare('UPDATE attendance SET late_penalty=0 WHERE id=?')->execute([ident(body()['id']??null)]);respond(['ok'=>true]);
        // Weekly schedule: the leader plans, everyone sees the same board.
        case 'schedule':respond($staff->week((string)($_GET['week']??date('Y-m-d'))));
        case 'schedule_save':guard('POST');roles($LEAD);$staff->saveSchedule(body(),$me);respond(['ok'=>true]);
        case 'schedule_delete':guard('POST');roles($LEAD);$staff->deleteSchedule(ident(body()['id']??null));respond(['ok'=>true]);
        case 'schedule_copy':guard('POST');roles($LEAD);respond(['copied'=>$staff->copyWeek(reqstr(body(),'week'),$me)]);
        // Shift swap / day off: staff ask, the leader approves.
        case 'requests':respond(['items'=>$staff->requests($cashier?$me:null)]);
        case 'request_create':guard('POST');$b=body();$staff->createRequest($me,ident($b['schedule_id']??null),reqstr($b,'type'),isset($b['to_user_id'])&&$b['to_user_id']!==''&&$b['to_user_id']!==null?ident($b['to_user_id']):null,reqstr($b,'reason'));respond(['ok'=>true]);
        case 'request_cancel':guard('POST');$staff->cancelRequest($me,ident(body()['id']??null));respond(['ok'=>true]);
        case 'request_decide':guard('POST');roles($LEAD);$b=body();$staff->decide(ident($b['id']??null),!empty($b['approve']),$me);respond(['ok'=>true]);
        case 'payroll':
            // Owner and leader: everyone. Others: only their own payslip.
            respond(['month'=>$month,'items'=>$staff->payroll($month,$cashier?$me:null),'rules'=>$staff->rules()]);
        case 'payslip':
            // One employee with every shift and OT; staff only their own.
            respond($staff->payslip($month,$cashier?$me:ident($_GET['user_id']??$me)));
        case 'payroll_adjust':
            guard('POST');roles($LEAD);$b=body();
            $staff->saveAdjustment(ident($b['user_id']??null),reqstr($b,'month'),optnum($b,'bonus')??0,optnum($b,'allowance')??0,optnum($b,'deduction')??0,reqstr($b,'note'));respond(['ok'=>true]);
        // Overtime: staff ask, the leader approves; paid ×2 of the band rate.
        case 'overtime':respond(['items'=>$staff->overtime($month,$cashier?$me:null)]);
        case 'overtime_create':guard('POST');$staff->createOvertime($me,!$cashier,body());respond(['ok'=>true]);
        case 'overtime_decide':guard('POST');roles($LEAD);$b=body();$staff->decideOvertime(ident($b['id']??null),!empty($b['approve']),$me);respond(['ok'=>true]);
        case 'overtime_cancel':guard('POST');$staff->cancelOvertime($me,ident(body()['id']??null));respond(['ok'=>true]);
        case 'payroll_export':
            roles($LEAD);StaffService::range($month);
            $file=$staff->exportPayroll($month,$svc->settings()['store_name']?:'CafeFlow');
            header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            header('Content-Disposition: attachment; filename="bang-luong-'.$month.'.xlsx"');
            header('Content-Length: '.strlen($file));echo $file;exit;
        case 'menu':respond(['limits'=>$svc->servingLimits(),'items'=>$svc->all('menu_items'),'categories'=>$svc->all('categories')]);
        case 'menu_save':
            guard('POST');roles($LEAD);$b=body();
            $svc->upsertMenu(['id'=>(int)($b['id']??0),'name'=>reqstr($b,'name'),'category_id'=>(int)($b['category_id']??0),'price'=>numeric($b,'price'),'is_active'=>!empty($b['is_active'])?1:0,'icon'=>reqstr($b,'icon'),'description'=>reqstr($b,'description')]);respond(['ok'=>true]);
        case 'menu_delete':
            guard('POST');roles($LEAD);$b=body();$db->prepare('DELETE FROM menu_items WHERE id=?')->execute([ident($b['id']??null)]);respond(['ok'=>true]);
        case 'category_save':
            guard('POST');roles($LEAD);$b=body();$name=reqstr($b,'name');if($name===''||mb_strlen($name)>100)throw new DomainException('Tên danh mục không hợp lệ.');
            $id=(int)($b['id']??0);
            if($id){$db->prepare('UPDATE categories SET name=? WHERE id=?')->execute([$name,$id]);respond(['ok'=>true,'id'=>$id]);}
            $stmt=$db->prepare('INSERT INTO categories(name) VALUES (?)');$stmt->execute([$name]);respond(['ok'=>true,'id'=>(int)$db->lastInsertId()]);
        case 'category_delete':
            guard('POST');roles($LEAD);$b=body();$db->prepare('DELETE FROM categories WHERE id=?')->execute([ident($b['id']??null)]);respond(['ok'=>true]);
        case 'ingredients':respond(['items'=>$hide($svc->all('ingredients'),['unit_cost'])]);
        case 'ingredient_save':
            guard('POST');roles($LEAD);$b=body();
            $svc->upsertIngredient(['id'=>(int)($b['id']??0),'name'=>reqstr($b,'name'),'unit'=>reqstr($b,'unit'),'stock_qty'=>numeric($b,'stock_qty'),'min_qty'=>numeric($b,'min_qty'),'unit_cost'=>$owner?numeric($b,'unit_cost'):$costOf((int)($b['id']??0)),'category'=>reqstr($b,'category')]);respond(['ok'=>true]);
        case 'ingredient_delete':
            guard('POST');roles($LEAD);$b=body();
            try{$db->prepare('DELETE FROM ingredients WHERE id=?')->execute([ident($b['id']??null)]);}
            catch(PDOException $e){if($e->getCode()==='23000')throw new DomainException('Nguyên liệu đang dùng trong công thức hoặc đã có lịch sử kho; không thể xóa.');throw $e;}
            respond(['ok'=>true]);
        case 'restock':
            guard('POST');roles($LEAD);$b=body();$svc->restock(ident($b['ingredient_id']??null),numeric($b,'qty',0.001),$me,reqstr($b,'note'));respond(['ok'=>true]);
        case 'stock_waste':
            guard('POST');roles($LEAD);$b=body();$svc->waste(ident($b['ingredient_id']??null),numeric($b,'qty',0.001),$me,reqstr($b,'note'));respond(['ok'=>true]);
        case 'stock_report':
            // Nhập – Xuất – Tồn; money columns for the owner only.
            roles($LEAD);$from=(string)($_GET['from']??date('Y-m-01'));$to=(string)($_GET['to']??date('Y-m-d'));
            if(!validDate($from)||!validDate($to)||$from>$to)throw new DomainException('Khoảng ngày không hợp lệ.');
            respond(['from'=>$from,'to'=>$to,'items'=>$hide($svc->stockReport($from,$to),['unit_cost','value','used_value','wasted_value'])]);
        case 'stock_adjust':
            guard('POST');roles($LEAD);$b=body();$svc->adjustStock(ident($b['ingredient_id']??null),numeric($b,'counted_qty'),$me,reqstr($b,'note'));respond(['ok'=>true]);
        case 'recipe':roles($LEAD);respond(['items'=>$svc->recipe(ident($_GET['menu_id']??null))]);
        case 'recipe_save':
            guard('POST');roles($LEAD);$b=body();$svc->saveRecipe(ident($b['menu_item_id']??null),ident($b['ingredient_id']??null),numeric($b,'quantity',0.001));respond(['ok'=>true]);
        case 'recipe_delete':
            guard('POST');roles($LEAD);$b=body();$svc->deleteRecipe(ident($b['menu_item_id']??null),ident($b['ingredient_id']??null));respond(['ok'=>true]);
        case 'checkout':
            guard('POST');$b=body();$cart=$b['cart']??null;if(!is_array($cart))throw new DomainException('Giỏ hàng không hợp lệ.');
            $type=reqstr($b,'order_type')?:'take_away';$table=$type==='dine_in'?reqstr($b,'table_label'):'';
            if($type==='dine_in'){ // dine-in orders must name an existing, active table
                $t=$db->prepare('SELECT 1 FROM cafe_tables WHERE name=? AND is_active=1');$t->execute([$table]);
                if(!$t->fetchColumn())throw new DomainException('Chọn bàn cho đơn uống tại quán.');
            }
            // Every POS checkout carries its own key so a double tap or a network retry never charges twice.
            if(!isset($b['request_id']))throw new DomainException('Thiếu mã yêu cầu thanh toán (request_id). Tải lại POS.');
            $method=reqstr($b,'payment_method');$opts=[];
            if($method==='transfer'){ // a bank transfer is confirmed by a leader against the bank statement
                roles($LEAD);$opts=['transfer_reference'=>$b['transfer_reference']??null,'transfer_amount'=>$b['transfer_amount']??null];
            }
            $id=$svc->createOrder($cart,$method,$me,reqstr($b,'note'),$opts+[
                'request_id'=>$b['request_id'],
                'discount'=>optnum($b,'discount')??0,'discount_percent'=>optnum($b,'discount_percent')??0,'discount_reason'=>reqstr($b,'discount_reason'),'bank'=>optnum($b,'bank')??1,'order_type'=>$type,'table_label'=>$table,'cash_received'=>optnum($b,'cash_received')]);
            respond(['ok'=>true,'order'=>$hide([$svc->order($id)],['estimated_cost'])[0]],201);
        case 'orders':
            $f=['from'=>(string)($_GET['from']??''),'to'=>(string)($_GET['to']??''),'status'=>(string)($_GET['status']??''),'q'=>mb_substr(trim((string)($_GET['q']??'')),0,40)];
            foreach(['from','to'] as $k)if($f[$k]!==''&&!validDate($f[$k]))throw new DomainException('Ngày không hợp lệ.');
            if($cashier)$f['created_by']=$me;
            respond(['items'=>$hide($svc->orders($f),['estimated_cost'])]);
        case 'order':
            $o=$svc->order(ident($_GET['id']??null));
            if($cashier&&(int)$o['created_by']!==$me)respond(['error'=>'Bạn chỉ xem được hóa đơn do mình tạo.'],403);
            respond(['item'=>$hide([$o],['estimated_cost'])[0],'settings'=>$svc->settings()]);
        case 'order_cancel':
            guard('POST');roles($LEAD);$b=body();$id=ident($b['id']??null);$svc->cancelOrder($id,$me,reqstr($b,'reason'));respond(['ok'=>true,'order'=>$hide([$svc->order($id)],['estimated_cost'])[0]]);
        case 'movements':
            roles($LEAD);$rows=$db->query('SELECT m.id,m.ingredient_id,i.name ingredient_name,i.unit,m.change_qty,m.movement_type,m.order_id,m.note,m.created_at,u.full_name FROM inventory_movements m JOIN ingredients i ON i.id=m.ingredient_id JOIN users u ON u.id=m.created_by ORDER BY m.id DESC LIMIT 300')->fetchAll();respond(['items'=>$rows]);
        case 'reports':
            roles($LEAD);$from=(string)($_GET['from']??date('Y-m-01'));$to=(string)($_GET['to']??date('Y-m-d'));
            if(!validDate($from)||!validDate($to)||$from>$to)throw new DomainException('Khoảng ngày không hợp lệ.');
            $r=$svc->reportDetail($from,$to);$r['items']=$hide($r['items'],['cost','gross_profit']);respond($r);
        case 'assistant':
            guard('POST');$b=body();respond(['reply'=>$insight->assistant(reqstr($b,'message')),'mode'=>'demo']);
        case 'forecast':respond(['items'=>$insight->forecast()]);
        case 'alerts':respond(['items'=>$insight->alerts()]);
        // Daily shift report: everyone can record money spent today; leader / owner see and close the report.
        case 'expenses':respond(['items'=>$daily->expenses($cashier?date('Y-m-d'):$day)]);
        case 'expense_add':
            guard('POST');$b=body();$daily->addExpense($cashier?date('Y-m-d'):(validDate(reqstr($b,'day'))?reqstr($b,'day'):date('Y-m-d')),numeric($b,'amount'),reqstr($b,'description'),reqstr($b,'source')?:'ket',$me);respond(['ok'=>true]);
        case 'expense_delete':guard('POST');$daily->deleteExpense(ident(body()['id']??null),$me,!$cashier);respond(['ok'=>true]);
        case 'revenue_export':
            roles($LEAD);StaffService::range($month);
            $file=$daily->exportMonth($month,$svc->settings()['store_name']?:'CafeFlow',$owner);
            header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            header('Content-Disposition: attachment; filename="doanh-thu-'.$month.'.xlsx"');
            header('Content-Length: '.strlen($file));echo $file;exit;
        case 'owner_summary':roles($OWNER);StaffService::range($month);respond($daily->ownerSummary($month,$staff->payroll($month)));
        // Store's purchase list (Order NVL) and base preparations (Set up nguyên liệu).
        case 'supplies':roles($LEAD);respond(['items'=>$db->query('SELECT *, GREATEST(max_qty-stock_qty,0) order_qty FROM supplies ORDER BY supplier, name')->fetchAll()]);
        case 'supply_save':
            guard('POST');roles($LEAD);$b=body();$v=fn($k)=>max(0,(int)($b[$k]??0));
            $db->prepare('UPDATE supplies SET stock_qty=?,min_qty=?,max_qty=? WHERE id=?')->execute([$v('stock_qty'),$v('min_qty'),$v('max_qty'),ident($b['id']??null)]);respond(['ok'=>true]);
        case 'preps':roles($LEAD);respond(['items'=>$db->query('SELECT * FROM preps ORDER BY id')->fetchAll()]);
        case 'daily_report':roles($LEAD);respond(['report'=>$daily->report($day)]);
        case 'daily_close':
            guard('POST');roles($LEAD);$b=body();$daily->close($day,numeric($b,'opening_cash'),optnum($b,'counted_cash'),reqstr($b,'note'),$me);respond(['report'=>$daily->report($day)]);
        case 'settings':respond(['settings'=>$svc->settings()]);
        case 'settings_save':
            guard('POST');roles($OWNER);$svc->saveSettings(body());respond(['ok'=>true,'settings'=>$svc->settings()]);
        case 'password_change':
            guard('POST');$b=body();$svc->changePassword($me,(string)($b['old_password']??''),(string)($b['new_password']??''));respond(['ok'=>true]);
        // Staff accounts: owner manages everyone; a leader manages everyone except owner accounts and cannot hand out the owner role.
        case 'team':roles($LEAD);respond(['items'=>$svc->all('users')]);
        case 'team_create':
            guard('POST');roles($LEAD);$b=body();$username=reqstr($b,'username');$name=reqstr($b,'full_name');$password=(string)($b['password']??'');$role=reqstr($b,'role');
            if(!preg_match('/^[a-zA-Z0-9_.-]{3,60}$/',$username)||$name===''||mb_strlen($name)>120||strlen($password)<10||!in_array($role,$ROLES,true))throw new DomainException('Tên đăng nhập, mật khẩu hoặc vai trò không hợp lệ.');
            $guardTeam(null,$role);
            $stmt=$db->prepare('INSERT INTO users(username,full_name,password_hash,role,hourly_rate) VALUES(?,?,?,?,?)');$stmt->execute([$username,$name,password_hash($password,PASSWORD_DEFAULT),$role,optnum($b,'hourly_rate')??0]);respond(['ok'=>true]);
        case 'team_pay':
            // Leader sets how each person is paid: part-time by the hour or full-time monthly base.
            guard('POST');roles($LEAD);$b=body();$type=reqstr($b,'pay_type');if(!in_array($type,['part','full'],true))throw new DomainException('Hình thức lương không hợp lệ.');
            $guardTeam(ident($b['id']??null),null);
            $db->prepare('UPDATE users SET pay_type=?,base_salary=? WHERE id=?')->execute([$type,$type==='full'?(optnum($b,'base_salary')??0):0,ident($b['id']??null)]);respond(['ok'=>true]);
        case 'team_update':
            guard('POST');roles($LEAD);$b=body();$target=ident($b['id']??null);$name=reqstr($b,'full_name');$role=reqstr($b,'role');$password=(string)($b['password']??'');
            if($name===''||mb_strlen($name)>120||!in_array($role,$ROLES,true))throw new DomainException('Tên hoặc vai trò không hợp lệ.');
            $guardTeam($target,$role);
            if($target===$me&&$role!==$current['role'])throw new DomainException('Không thể tự đổi quyền tài khoản đang dùng.');
            $db->prepare('UPDATE users SET full_name=?,role=?,hourly_rate=? WHERE id=?')->execute([$name,$role,optnum($b,'hourly_rate')??0,$target]);
            if($password!==''){if(strlen($password)<10)throw new DomainException('Mật khẩu mới phải có ít nhất 10 ký tự.');
                $db->prepare('UPDATE users SET password_hash=? WHERE id=?')->execute([password_hash($password,PASSWORD_DEFAULT),$target]);
                $db->prepare('DELETE FROM api_tokens WHERE user_id=?')->execute([$target]);}
            respond(['ok'=>true]);
        case 'team_toggle':
            guard('POST');roles($LEAD);$b=body();$target=ident($b['id']??null);if($target===$me)throw new DomainException('Không thể tự khóa tài khoản đang dùng.');
            $guardTeam($target,null);
            $stmt=$db->prepare('UPDATE users SET is_active=? WHERE id=?');$stmt->execute([!empty($b['is_active'])?1:0,$target]);
            if(empty($b['is_active']))$db->prepare('DELETE FROM api_tokens WHERE user_id=?')->execute([$target]);
            respond(['ok'=>true]);
        default:respond(['error'=>'Không tìm thấy API.'],404);
    }
} catch(Throwable $e) {
    $status=$e instanceof DomainException||$e instanceof InvalidArgumentException?422:500;
    if($e instanceof PDOException && $e->getCode()==='23000')$status=409;
    if($e instanceof ConflictException)respond(['error'=>$e->getMessage()],409);
    error_log('[CafeFlow API] '.get_class($e).': '.$e->getMessage());
    respond(['error'=>$status===500?'Không thể xử lý yêu cầu. Kiểm tra cấu hình và nhật ký PHP.':($status===409?'Dữ liệu bị trùng hoặc vi phạm ràng buộc.':$e->getMessage())],$status);
}
