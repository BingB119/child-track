# One-time: copy SSH public key to server (then no more passwords)
# Usage: .\deploy\setup-ssh-key.ps1 -Server root@60.205.179.23

param(
  [string]$Server = "root@60.205.179.23"
)

$sshDir = "$env:USERPROFILE\.ssh"
$key = "$sshDir\id_rsa"
$pub = "$sshDir\id_rsa.pub"

if (-not (Test-Path $sshDir)) {
  New-Item -ItemType Directory -Path $sshDir -Force | Out-Null
}

if (-not (Test-Path $key)) {
  Write-Host "Creating SSH key..."
  ssh-keygen -t rsa -b 4096 -f $key -N '""'
}

Write-Host "Copy key to server (enter password ONE last time):"
Write-Host "  $Server"
Write-Host ""

$pubContent = Get-Content $pub -Raw
# type=ssh for Windows OpenSSH
cmd /c "type `"$pub`" | ssh $Server `"mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys`""

Write-Host ""
Write-Host "Done. Test:"
Write-Host "  ssh $Server `"echo OK`""
Write-Host "If you see OK without password, upload script will not ask again."
