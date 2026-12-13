<?php
declare(strict_types=1);
final class Auth {
    public static function user():?array{return $_SESSION['user']??null;}
    public static function login(string $username,string $password):bool {
        $s=Database::get()->prepare('SELECT id,username,full_name,role,password_hash,is_active FROM users WHERE username=? LIMIT 1');$s->execute([$username]);$u=$s->fetch();
        if(!$u||!$u['is_active']||!password_verify($password,$u['password_hash']))return false;
        session_regenerate_id(true);unset($u['password_hash'],$u['is_active']);$_SESSION['user']=$u;return true;
    }
    public static function requireLogin():void {if(!self::user())redirect('login');}
    public static function requireRole(array $roles):void {self::requireLogin();if(!in_array(self::user()['role'],$roles,true)){http_response_code(403);throw new DomainException('Bạn không có quyền thực hiện thao tác này.');}}
    public static function logout():void {$_SESSION=[];session_regenerate_id(true);}
}
