# Upload project to Aliyun server from Windows
# Usage: .\deploy\upload-from-windows.ps1 -Server root@60.205.179.23
# Tip: run deploy\setup-ssh-key.ps1 once to avoid typing password every time

param(
  [string]$Server = "root@60.205.179.23",
  [string]$RemoteDir = "/opt/childtrack"
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path "$Root\frontend\package.json")) {
  throw "frontend\package.json not found. Run from project root."
}

Get-ChildItem "$Root\deploy\*.sh" | ForEach-Object {
  $c = [IO.File]::ReadAllText($_.FullName) -replace "`r`n", "`n" -replace "`r", "`n"
  [IO.File]::WriteAllText($_.FullName, $c)
}

Write-Host ""
Write-Host "[1/3] Pack project..."
$tempTar = Join-Path $env:TEMP "childtrack-deploy.tar.gz"
if (Test-Path $tempTar) { Remove-Item $tempTar -Force }
Push-Location $Root
try {
  & tar --exclude=node_modules --exclude=frontend/node_modules --exclude=backend-node/node_modules `
    --exclude=frontend/dist --exclude=frontend/android --exclude=.git `
    -czf $tempTar .
} finally {
  Pop-Location
}
$sizeMb = [math]::Round((Get-Item $tempTar).Length / 1MB, 1)
Write-Host "      OK: $sizeMb MB"

Write-Host "[2/3] Upload tar (password #1)..."
ssh $Server "mkdir -p $RemoteDir"
scp $tempTar "${Server}:/tmp/childtrack-deploy.tar.gz"

Write-Host "[3/3] Extract on server (password #2, last time)..."
$remoteCmd = "mkdir -p $RemoteDir && " +
  "if [ -f ${RemoteDir}/.env.docker ]; then cp ${RemoteDir}/.env.docker /tmp/childtrack-env.docker.bak; fi && " +
  "rm -rf ${RemoteDir}/* && " +
  "tar -xzf /tmp/childtrack-deploy.tar.gz -C $RemoteDir && " +
  "rm -f /tmp/childtrack-deploy.tar.gz && " +
  "if [ -f /tmp/childtrack-env.docker.bak ]; then cp /tmp/childtrack-env.docker.bak ${RemoteDir}/.env.docker && rm -f /tmp/childtrack-env.docker.bak; fi && " +
  "find $RemoteDir/deploy -name '*.sh' -exec sed -i 's/\r$//' {} + && " +
  "chmod +x $RemoteDir/deploy/bootstrap-ubuntu.sh $RemoteDir/deploy/clean-server.sh $RemoteDir/deploy/docker-deploy.sh && " +
  "ls -la $RemoteDir/deploy/"
ssh $Server $remoteCmd

Remove-Item $tempTar -Force -ErrorAction SilentlyContinue

Write-Host ""
Write-Host "=========================================="
Write-Host " UPLOAD DONE (only 2 passwords this time)"
Write-Host " Next:"
Write-Host "   ssh $Server"
Write-Host "   PUBLIC_HOST=60.205.179.23 bash /opt/childtrack/deploy/bootstrap-ubuntu.sh"
Write-Host " Phone: http://60.205.179.23"
Write-Host ""
Write-Host " To never type password again:"
Write-Host "   .\deploy\setup-ssh-key.ps1 -Server $Server"
Write-Host "=========================================="
