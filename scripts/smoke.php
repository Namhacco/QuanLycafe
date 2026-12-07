<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit('CLI only');
require dirname(__DIR__).'/app/bootstrap.php';
$checks=['PHP >= 8.1'=>PHP_VERSION_ID>=80100,'PDO available'=>extension_loaded('PDO'),'MySQL PDO driver'=>in_array('mysql',PDO::getAvailableDrivers(),true),'Password hashing'=>password_verify('demo',password_hash('demo',PASSWORD_DEFAULT))];
foreach($checks as $k=>$v)echo ($v?'PASS':'FAIL')." $k\n";
if(in_array('mysql',PDO::getAvailableDrivers(),true)){
 try{$db=Database::get();foreach(['users','categories','menu_items','ingredients','recipes','orders','order_items','inventory_movements'] as $t){$db->query("SELECT 1 FROM `$t` LIMIT 1");echo "PASS table $t\n";}}
 catch(Throwable $e){echo 'DB NOT READY: '.$e->getMessage()."\n";}
}
