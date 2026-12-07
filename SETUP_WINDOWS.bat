@echo off
chcp 65001 >nul
echo =====================================
echo CAFE FLOW AI - XAMPP CHECK
 echo =====================================
if not exist "C:\xampp\php\php.exe" (
 echo Khong tim thay C:\xampp\php\php.exe
 echo Hay cai XAMPP va sua duong dan trong file nay neu can.
 pause
 exit /b 1
)
if not exist ".env" (
 copy /Y ".env.example" ".env"
 echo Da tao file .env. Hay kiem tra ket noi DB.
)
"C:\xampp\php\php.exe" "scripts\smoke.php"
echo.
echo Import database/schema.sql va database/demo_seed.sql trong phpMyAdmin.
echo Tao tai khoan admin theo huong dan README.md.
pause
