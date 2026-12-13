<?php
declare(strict_types=1);
final class Database {
    private static ?PDO $pdo=null;
    public static function get():PDO {
        if(self::$pdo) return self::$pdo;
        $host=getenv('DB_HOST')?:'127.0.0.1';$port=getenv('DB_PORT')?:'3306';
        $name=getenv('DB_NAME')?:'cafeflow_ai';
        $dsn="mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";
        return self::$pdo=new PDO($dsn,getenv('DB_USER')?:'root',getenv('DB_PASSWORD')?:'',[
            PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_EMULATE_PREPARES=>false,
            PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,
        ]);
    }
}
