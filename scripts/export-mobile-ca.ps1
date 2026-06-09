# 导出 mkcert 根证书，供手机安装后信任 https://局域网IP:5173
$ErrorActionPreference = 'Stop'

$mkcert = Get-Command mkcert -ErrorAction SilentlyContinue
if (-not $mkcert) {
    Write-Host '未找到 mkcert。请先安装: winget install FiloSottile.mkcert' -ForegroundColor Yellow
    Write-Host '或先运行一次 npm run dev，让 vite-plugin-mkcert 自动下载。'
    exit 1
}

& mkcert -install | Out-Null
$caRoot = & mkcert -CAROOT
$src = Join-Path $caRoot 'rootCA.pem'
$destDir = Join-Path $PSScriptRoot '..\frontend\certs'
$dest = Join-Path $destDir 'rootCA-mobile.pem'

New-Item -ItemType Directory -Force -Path $destDir | Out-Null
Copy-Item $src $dest -Force

Write-Host ''
Write-Host '根证书已导出:' -ForegroundColor Green
Write-Host $dest
Write-Host ''
Write-Host '手机安装步骤 (Android):' -ForegroundColor Cyan
Write-Host '  1. 把 rootCA-mobile.pem 传到手机'
Write-Host '  2. 设置 -> 安全 -> 加密与凭据 -> 安装证书 -> CA 证书'
Write-Host '  3. 选该文件安装，再用 https://你的电脑IP:5173 访问'
Write-Host ''
Write-Host '若不想装证书，也可在浏览器警告页点「高级」->「继续前往」。'
