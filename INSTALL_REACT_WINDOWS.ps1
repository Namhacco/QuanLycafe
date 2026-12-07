# PowerShell: run from C:\xampp\htdocs\CafeFlow_AI\
$ErrorActionPreference = 'Stop'
if (!(Test-Path '.\api.php') -or !(Test-Path '.\frontend\package.json')) { throw 'Hay mo PowerShell tai thu muc goc CafeFlow_AI.' }
if (!(Get-Command node -ErrorAction SilentlyContinue)) { throw 'Chua cai Node.js LTS.' }
if (!(Get-Command npm -ErrorAction SilentlyContinue)) { throw 'Chua cai npm.' }
if (!(Test-Path '.\.env')) { Copy-Item '.\.env.example' '.\.env'; Write-Host 'Da tao .env - kiem tra thong tin MySQL truoc khi tiep tuc.' }
Push-Location '.\frontend'
try {
  npm install
  if ($LASTEXITCODE -ne 0) { throw 'npm install that bai. Kiem tra ket noi Internet.' }
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'Build React that bai.' }
} finally { Pop-Location }
Write-Host 'Build thanh cong. Mo http://localhost:8080/CafeFlow_AI/web/'
Write-Host 'Backend PHP cu van mo duoc tai http://localhost:8080/CafeFlow_AI/'
