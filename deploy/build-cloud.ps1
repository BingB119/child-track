# 为云服务器构建前端（Windows）
# Usage: .\deploy\build-cloud.ps1 -ApiOrigin http://60.205.179.23

param(
  [Parameter(Mandatory = $true)]
  [string]$ApiOrigin
)

$Root = Split-Path -Parent $PSScriptRoot
$Frontend = Join-Path $Root "frontend"

$envContent = @"
VITE_API_ORIGIN=$ApiOrigin
"@

$envContent | Out-File -Encoding utf8NoBOM (Join-Path $Frontend ".env.production")
Write-Host "Wrote .env.production with VITE_API_ORIGIN=$ApiOrigin"

Push-Location $Frontend
npm run build
Pop-Location

Write-Host ""
Write-Host "Build OK: frontend/dist"
Write-Host "Upload: scp -r frontend/dist/* root@YOUR_IP:/var/www/childtrack/"
