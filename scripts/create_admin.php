<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'){http_response_code(403);exit('CLI only');}
require dirname(__DIR__).'/app/bootstrap.php';
if($argc<4){fwrite(STDERR,"Usage: php scripts/create_admin.php username password \"Full name\"\n");exit(1);}
[$script,$username,$password,$name]=$argv;
if(!preg_match('/^[a-zA-Z0-9_.-]{3,60}$/',$username)||strlen($password)<10||trim($name)===''){
 fwrite(STDERR,"Username ≥3 ký tự, password ≥10 ký tự, full name bắt buộc.\n");exit(1);
}
try{
 $db=Database::get();$s=$db->prepare("INSERT INTO users(username,full_name,password_hash,role) VALUES(?,?,?,'admin')");
 $s->execute([$username,$name,password_hash($password,PASSWORD_DEFAULT)]);
 echo "Created admin: $username\n";
}catch(Throwable $e){fwrite(STDERR,'Error: '.$e->getMessage()."\n");exit(1);}
