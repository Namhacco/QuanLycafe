<?php
declare(strict_types=1);
require __DIR__.'/app/bootstrap.php';
$route=(string)($_GET['r']??'dashboard');
if(!preg_match('/^[a-z_-]{2,40}$/',$route)){$route='dashboard';}
try{$db=Database::get();$svc=new CafeService($db);}catch(Throwable $e){http_response_code(503);echo '<h2>Không kết nối được MySQL.</h2><p>Kiểm tra .env, khởi động XAMPP và import database/schema.sql.</p>';exit;}
function render(string $page,array $data=[]):void {extract($data,EXTR_SKIP);include __DIR__.'/views/layout_top.php';include __DIR__.'/views/'.$page.'.php';include __DIR__.'/views/layout_bottom.php';}
try {
 if($route==='login') {
    if(Auth::user())redirect('dashboard');
    if($_SERVER['REQUEST_METHOD']==='POST') {verify_csrf();if(Auth::login(field('username'),field('password')))redirect('dashboard');flash('Sai tài khoản hoặc mật khẩu.','error');redirect('login');}
    render('login');exit;
 }
 if($route==='logout') {if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('Sai phương thức.');verify_csrf();Auth::logout();redirect('login');}
 Auth::requireLogin();
 $role=Auth::user()['role'];
 $manage=['admin','manager'];
 if($_SERVER['REQUEST_METHOD']==='POST')verify_csrf();
 switch($route){
 case 'dashboard':render('dashboard',['stats'=>$svc->dashboard()]);break;
 case 'pos':render('pos',['limits'=>$svc->servingLimits(),'items'=>array_values(array_filter($svc->all('menu_items'),fn($x)=>(int)$x['is_active']===1))]);break;
 case 'checkout':
    if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('Chỉ hỗ trợ POST.');
    $cart=json_decode((string)($_POST['cart']??''),true,512,JSON_THROW_ON_ERROR);
    if(!is_array($cart))throw new DomainException('Giỏ hàng không hợp lệ.');
    $id=$svc->createOrder($cart,field('payment_method'),(int)Auth::user()['id'],field('note'));
    flash('Thanh toán thành công. Nguyên liệu đã được trừ kho tự động.');header('Location: '.url('invoice').'&id='.$id);exit;
 case 'invoice':
    $id=filter_input(INPUT_GET,'id',FILTER_VALIDATE_INT);render('invoice',['order'=>$svc->order((int)$id)]);break;
 case 'orders':render('orders',['rows'=>$svc->orders()]);break;
 case 'menu':render('menu',['items'=>$svc->all('menu_items'),'categories'=>$svc->all('categories')]);break;
 case 'menu_save':
    Auth::requireRole($manage);if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('POST required');
    $svc->upsertMenu(['id'=>(int)field('id','0'),'name'=>field('name'),'category_id'=>(int)field('category_id','0'),'price'=>nonnegative_number('price'),'is_active'=>field('is_active','1')==='1'?1:0]);flash('Đã lưu món ăn/uống.');redirect('menu');
 case 'inventory':render('inventory',['items'=>$svc->all('ingredients')]);break;
 case 'inventory_save':
    Auth::requireRole($manage);if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('POST required');
    $svc->upsertIngredient(['id'=>(int)field('id','0'),'name'=>field('name'),'unit'=>field('unit'),'stock_qty'=>nonnegative_number('stock_qty'),'min_qty'=>nonnegative_number('min_qty'),'unit_cost'=>nonnegative_number('unit_cost')]);flash('Đã lưu nguyên liệu.');redirect('inventory');
 case 'restock':
    Auth::requireRole($manage);if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('POST required');
    $svc->restock(positive_id('ingredient_id'),nonnegative_number('qty'),(int)Auth::user()['id'],field('note'));flash('Đã nhập kho và ghi lịch sử biến động.');redirect('inventory');
 case 'recipe':
    Auth::requireRole($manage);
    $menuId=filter_input(INPUT_GET,'menu_id',FILTER_VALIDATE_INT);
    if(!$menuId)throw new DomainException('Thiếu mã món.');
    $list=$svc->all('menu_items');$menuItem=null;foreach($list as $m)if((int)$m['id']===$menuId)$menuItem=$m;
    if(!$menuItem)throw new DomainException('Không tìm thấy món.');
    render('recipe',['menuItem'=>$menuItem,'ingredients'=>$svc->all('ingredients'),'recipe'=>$svc->recipe($menuId)]);break;
 case 'recipe_save':
    Auth::requireRole($manage);if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('POST required');
    $id=positive_id('menu_item_id');$svc->saveRecipe($id,positive_id('ingredient_id'),nonnegative_number('quantity'));flash('Đã cập nhật công thức.');header('Location: '.url('recipe').'&menu_id='.$id);exit;
 case 'recipe_delete':
    Auth::requireRole($manage);if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('POST required');
    $id=positive_id('menu_item_id');$svc->deleteRecipe($id,positive_id('ingredient_id'));flash('Đã bỏ nguyên liệu khỏi công thức.');header('Location: '.url('recipe').'&menu_id='.$id);exit;
 case 'reports':
    Auth::requireRole($manage);$from=(string)($_GET['from']??date('Y-m-01'));$to=(string)($_GET['to']??date('Y-m-d'));
    if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$from)||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$to))throw new DomainException('Ngày không hợp lệ.');
    if($from>$to)throw new DomainException('Ngày bắt đầu phải trước ngày kết thúc.');
    render('reports',['rows'=>$svc->report($from,$to),'from'=>$from,'to'=>$to]);break;
 case 'assistant':render('assistant');break;
 case 'assistant_reply':
    if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('POST required');
    header('Content-Type: application/json; charset=utf-8');$role=Auth::user()['role']??'';echo json_encode(['reply'=>(new InsightService($db,$role==='admin',$role!=='cashier'))->assistant(field('message'))],JSON_UNESCAPED_UNICODE);exit;
 case 'team':Auth::requireRole(['admin']);render('team',['users'=>$svc->all('users')]);break;
 case 'team_create':
    Auth::requireRole(['admin']);if($_SERVER['REQUEST_METHOD']!=='POST')throw new DomainException('POST required');
    $username=field('username');$name=field('full_name');$pass=field('password');$newRole=field('role');
    if(!preg_match('/^[a-zA-Z0-9_.-]{3,60}$/',$username)||$name===''||strlen($pass)<10||!in_array($newRole,['admin','manager','cashier'],true))throw new DomainException('Thông tin nhân viên không hợp lệ; mật khẩu ít nhất 10 ký tự.');
    $s=$db->prepare('INSERT INTO users(username,full_name,password_hash,role) VALUES(?,?,?,?)');$s->execute([$username,$name,password_hash($pass,PASSWORD_DEFAULT),$newRole]);flash('Đã tạo tài khoản nhân viên.');redirect('team');
 default:http_response_code(404);render('error',['error'=>'Không tìm thấy trang.']);
 }
}catch(Throwable $e){
 if($route==='assistant_reply'){http_response_code(422);header('Content-Type: application/json; charset=utf-8');echo json_encode(['error'=>$e instanceof PDOException?'Lỗi cơ sở dữ liệu.':$e->getMessage()],JSON_UNESCAPED_UNICODE);exit;}
 http_response_code($e instanceof DomainException?422:500);
 render('error',['error'=>$e instanceof PDOException?'Không thể thực hiện thao tác với cơ sở dữ liệu. Kiểm tra dữ liệu hoặc cấu hình MySQL.':$e->getMessage()]);
}
