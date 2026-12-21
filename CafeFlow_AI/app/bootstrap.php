<?php
declare(strict_types=1);
require_once __DIR__.'/Database.php';
require_once __DIR__.'/Auth.php';
require_once __DIR__.'/CafeService.php';
require_once __DIR__.'/StaffService.php';
require_once __DIR__.'/DailyService.php';
require_once __DIR__.'/InsightService.php';
require_once __DIR__.'/Xlsx.php';
if (session_status() !== PHP_SESSION_ACTIVE) {
    session_set_cookie_params(['httponly'=>true,'samesite'=>'Lax','secure'=>!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS']!=='off']);
    session_start();
}
date_default_timezone_set('Asia/Ho_Chi_Minh');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
function envfile(): void {
    $file=dirname(__DIR__).'/.env'; if (!is_file($file)) return;
    foreach (file($file, FILE_IGNORE_NEW_LINES|FILE_SKIP_EMPTY_LINES) as $line) {
        $line=trim($line); if ($line==='' || $line[0]==='#' || !str_contains($line,'=')) continue;
        [$key,$val]=explode('=',$line,2); $key=trim($key);
        if (!preg_match('/^[A-Z][A-Z0-9_]*$/',$key) || getenv($key)!==false) continue;
        putenv($key.'='.trim(trim($val),"\"'"));
    }
}
envfile();
function e(mixed $value):string {return htmlspecialchars((string)$value, ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function url(string $route='dashboard'):string {return 'index.php?r='.rawurlencode($route);}
function redirect(string $route):never {header('Location: '.url($route));exit;}
function csrf():string {return $_SESSION['csrf']??=bin2hex(random_bytes(32));}
function verify_csrf():void {if (!hash_equals(csrf(),(string)($_POST['_csrf']??''))){http_response_code(419);throw new RuntimeException('Phiên biểu mẫu đã hết hạn. Tải lại trang.');}}
function flash(string $message,string $type='ok'):void {$_SESSION['flash']=['message'=>$message,'type'=>$type];}
function money(mixed $v):string{return number_format((float)$v,0,',','.').' ₫';}
function field(string $name,string $default=''):string {return trim((string)($_POST[$name]??$default));}
function positive_id(string $name):int { $id=filter_var($_POST[$name]??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);if (!$id) throw new DomainException('Mã '.$name.' không hợp lệ.');return (int)$id;}
function nonnegative_number(string $name):float {$v=field($name); if($v===''||!is_numeric($v)||(float)$v<0) throw new DomainException('Số '.$name.' phải ≥ 0.');return (float)$v;}
