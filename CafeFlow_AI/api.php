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
function ident(mixed $v):int {$id=filter_var($v,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);if(!$id)throw new DomainException('Mã bản ghi không hợp lệ.');return (int)$id;}
function guard(string $method):void {if($_SERVER['REQUEST_METHOD']!==$method)respond(['error'=>'Sai phương thức HTTP'],405);}
function roles(array $allowed):void {if(!in_array(Auth::user()['role']??'', $allowed,true))respond(['error'=>'Bạn không có quyền thực hiện thao tác này.'],403);}
$action=(string)($_GET['action']??'bootstrap');
try {
    if($action==='login') {
       guard('POST');$b=body();$login=Auth::login(reqstr($b,'username'),reqstr($b,'password'));
       if(!$login)respond(['error'=>'Sai tài khoản hoặc mật khẩu.'],401);
       respond(['user'=>Auth::user(),'csrf'=>csrf()]);
    }
    if($action==='bootstrap') respond(['user'=>Auth::user(),'csrf'=>csrf()]);
    if(!Auth::user())respond(['error'=>'Vui lòng đăng nhập.'],401);
    if($_SERVER['REQUEST_METHOD']!=='GET') {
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
    $_SESSION['user']=$current;
    $svc=new CafeService($db);
    switch($action) {
        case 'overview':
            $stats=$svc->dashboard();
            $stats['gross_profit_today']=$db->query("SELECT COALESCE(SUM(total-estimated_cost),0) FROM orders WHERE status='paid' AND DATE(created_at)=CURDATE()")->fetchColumn();
            $stats['top_items']=$db->query("SELECT oi.item_name, SUM(oi.quantity) qty FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='paid' GROUP BY oi.item_name ORDER BY qty DESC LIMIT 5")->fetchAll();
            respond(['stats'=>$stats]);
        case 'menu':respond(['limits'=>$svc->servingLimits(),'items'=>$svc->all('menu_items'),'categories'=>$svc->all('categories')]);
        case 'menu_save':
            guard('POST');roles(['admin','manager']);$b=body();
            $svc->upsertMenu(['id'=>(int)($b['id']??0),'name'=>reqstr($b,'name'),'category_id'=>(int)($b['category_id']??0),'price'=>numeric($b,'price'),'is_active'=>!empty($b['is_active'])?1:0]);respond(['ok'=>true]);
        case 'category_save':
            guard('POST');roles(['admin','manager']);$b=body();$name=reqstr($b,'name');if($name===''||mb_strlen($name)>100)throw new DomainException('Tên danh mục không hợp lệ.');
            $stmt=$db->prepare('INSERT INTO categories(name) VALUES (?)');$stmt->execute([$name]);respond(['ok'=>true,'id'=>(int)$db->lastInsertId()]);
        case 'ingredients':respond(['items'=>$svc->all('ingredients')]);
        case 'ingredient_save':
            guard('POST');roles(['admin','manager']);$b=body();
            $svc->upsertIngredient(['id'=>(int)($b['id']??0),'name'=>reqstr($b,'name'),'unit'=>reqstr($b,'unit'),'stock_qty'=>numeric($b,'stock_qty'),'min_qty'=>numeric($b,'min_qty'),'unit_cost'=>numeric($b,'unit_cost')]);respond(['ok'=>true]);
        case 'restock':
            guard('POST');roles(['admin','manager']);$b=body();$svc->restock(ident($b['ingredient_id']??null),numeric($b,'qty',0.001),(int)Auth::user()['id'],reqstr($b,'note'));respond(['ok'=>true]);
        case 'recipe':roles(['admin','manager']);respond(['items'=>$svc->recipe(ident($_GET['menu_id']??null))]);
        case 'recipe_save':
            guard('POST');roles(['admin','manager']);$b=body();$svc->saveRecipe(ident($b['menu_item_id']??null),ident($b['ingredient_id']??null),numeric($b,'quantity',0.001));respond(['ok'=>true]);
        case 'recipe_delete':
            guard('POST');roles(['admin','manager']);$b=body();$svc->deleteRecipe(ident($b['menu_item_id']??null),ident($b['ingredient_id']??null));respond(['ok'=>true]);
        case 'checkout':
            guard('POST');$b=body();$cart=$b['cart']??null;if(!is_array($cart))throw new DomainException('Giỏ hàng không hợp lệ.');
            $id=$svc->createOrder($cart,reqstr($b,'payment_method'),(int)Auth::user()['id'],reqstr($b,'note'));respond(['ok'=>true,'order'=>$svc->order($id)],201);
        case 'orders':respond(['items'=>$svc->orders()]);
        case 'order':respond(['item'=>$svc->order(ident($_GET['id']??null))]);
        case 'movements':
            roles(['admin','manager']);$rows=$db->query('SELECT m.id,m.ingredient_id,i.name ingredient_name,i.unit,m.change_qty,m.movement_type,m.order_id,m.note,m.created_at,u.full_name FROM inventory_movements m JOIN ingredients i ON i.id=m.ingredient_id JOIN users u ON u.id=m.created_by ORDER BY m.id DESC LIMIT 200')->fetchAll();respond(['items'=>$rows]);
        case 'reports':
            roles(['admin','manager']);$from=(string)($_GET['from']??date('Y-m-01'));$to=(string)($_GET['to']??date('Y-m-d'));
            if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$from)||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$to)||$from>$to)throw new DomainException('Khoảng ngày không hợp lệ.');
            respond(['items'=>$svc->report($from,$to)]);
        case 'assistant':
            guard('POST');$b=body();respond(['reply'=>$svc->assistant(reqstr($b,'message')),'mode'=>'demo']);
        case 'team':roles(['admin']);respond(['items'=>$svc->all('users')]);
        case 'team_create':
            guard('POST');roles(['admin']);$b=body();$username=reqstr($b,'username');$name=reqstr($b,'full_name');$password=(string)($b['password']??'');$role=reqstr($b,'role');
            if(!preg_match('/^[a-zA-Z0-9_.-]{3,60}$/',$username)||$name===''||mb_strlen($name)>120||strlen($password)<10||!in_array($role,['admin','manager','cashier'],true))throw new DomainException('Tên đăng nhập, mật khẩu hoặc vai trò không hợp lệ.');
            $stmt=$db->prepare('INSERT INTO users(username,full_name,password_hash,role) VALUES(?,?,?,?)');$stmt->execute([$username,$name,password_hash($password,PASSWORD_DEFAULT),$role]);respond(['ok'=>true]);
        case 'team_toggle':
            guard('POST');roles(['admin']);$b=body();$target=ident($b['id']??null);if($target===(int)Auth::user()['id'])throw new DomainException('Không thể tự khóa tài khoản đang dùng.');
            $stmt=$db->prepare('UPDATE users SET is_active=? WHERE id=?');$stmt->execute([!empty($b['is_active'])?1:0,$target]);respond(['ok'=>true]);
        default:respond(['error'=>'Không tìm thấy API.'],404);
    }
} catch(Throwable $e) {
    $status=$e instanceof DomainException||$e instanceof InvalidArgumentException?422:500;
    if($e instanceof PDOException && $e->getCode()==='23000')$status=409;
    error_log('[CafeFlow API] '.get_class($e).': '.$e->getMessage());
    respond(['error'=>$status===500?'Không thể xử lý yêu cầu. Kiểm tra cấu hình và nhật ký PHP.':($status===409?'Dữ liệu bị trùng hoặc vi phạm ràng buộc.':$e->getMessage())],$status);
}
