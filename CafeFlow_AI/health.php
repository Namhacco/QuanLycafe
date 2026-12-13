<?php

header('Content-Type: application/json; charset=utf-8');

try {
    require_once __DIR__ . '/app/bootstrap.php';
    require_once __DIR__ . '/app/Database.php';

    $db = Database::get();
    $db->query("SELECT 1")->fetchColumn();

    http_response_code(200);

    echo json_encode([
        'status' => 'OK',
        'application' => 'CafeFlow AI',
        'server' => 'Running',
        'database' => 'Connected',
        'timestamp' => date('Y-m-d H:i:s')
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

} catch (Throwable $e) {
    http_response_code(503);

    echo json_encode([
        'status' => 'ERROR',
        'application' => 'CafeFlow AI',
        'database' => 'Unavailable',
        'timestamp' => date('Y-m-d H:i:s')
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
}