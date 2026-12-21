<?php
declare(strict_types=1);
final class Auth {
    /** User authenticated by a bearer token (mobile app); takes precedence over the web session. */
    private static ?array $tokenUser=null;
    private static ?string $tokenHash=null;
    public static function user():?array{return self::$tokenUser??($_SESSION['user']??null);}
    public static function viaToken():bool{return self::$tokenUser!==null;}
    private static function verify(string $username,string $password):?array {
        $s=Database::get()->prepare('SELECT id,username,full_name,role,password_hash,is_active FROM users WHERE username=? LIMIT 1');$s->execute([$username]);$u=$s->fetch();
        if(!$u||!$u['is_active']||!password_verify($password,$u['password_hash']))return null;
        unset($u['password_hash'],$u['is_active']);return $u;
    }
    public static function login(string $username,string $password):bool {
        $u=self::verify($username,$password);if(!$u)return false;
        session_regenerate_id(true);$_SESSION['user']=$u;return true;
    }
    /** Issue a 30-day bearer token for the mobile app. Only the SHA-256 hash is stored. */
    public static function issueToken(string $username,string $password,string $device=''):?array {
        $u=self::verify($username,$password);if(!$u)return null;
        $token=bin2hex(random_bytes(32));
        $s=Database::get()->prepare('INSERT INTO api_tokens(user_id,token_hash,device,expires_at) VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 30 DAY))');
        $s->execute([(int)$u['id'],hash('sha256',$token),mb_substr($device,0,120)]);
        self::$tokenUser=$u;return ['user'=>$u,'token'=>$token];
    }
    public static function useToken(string $token):bool {
        if(!preg_match('/^[a-f0-9]{64}$/',$token))return false;
        $hash=hash('sha256',$token);$db=Database::get();
        $s=$db->prepare('SELECT u.id,u.username,u.full_name,u.role FROM api_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=? AND t.expires_at>NOW() AND u.is_active=1');
        $s->execute([$hash]);$u=$s->fetch();if(!$u)return false;
        $db->prepare('UPDATE api_tokens SET last_used_at=NOW() WHERE token_hash=?')->execute([$hash]);
        self::$tokenUser=$u;self::$tokenHash=$hash;return true;
    }
    public static function refresh(array $current):void {if(self::$tokenUser!==null)self::$tokenUser=$current;else $_SESSION['user']=$current;}
    public static function requireLogin():void {if(!self::user())redirect('login');}
    public static function requireRole(array $roles):void {self::requireLogin();if(!in_array(self::user()['role'],$roles,true)){http_response_code(403);throw new DomainException('Bạn không có quyền thực hiện thao tác này.');}}
    public static function logout():void {
        if(self::$tokenHash!==null){Database::get()->prepare('DELETE FROM api_tokens WHERE token_hash=?')->execute([self::$tokenHash]);self::$tokenUser=null;self::$tokenHash=null;return;}
        $_SESSION=[];session_regenerate_id(true);
    }
}
