# RoleSignal: relanza los dashboards si su puerto no escucha (idempotente).
# :4321 = instalación personal (data/), :4322 = demo de la persona de ejemplo
# (data-fictional/). Uso manual o desde la automatización diaria del agente.

$root = Split-Path -Parent $PSScriptRoot

function Ensure-Server {
  param([int]$Port, [string]$DataDir = "")
  if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { return }
  $cmd = "npm run start -w server"
  if ($DataDir) { $cmd = "set `"DATA_DIR=$DataDir`" && set `"PORT=$Port`" && $cmd" }
  Start-Process -FilePath "cmd.exe" -ArgumentList @("/c", $cmd) -WorkingDirectory $root -WindowStyle Hidden
  Write-Output "relanzado :$Port"
}

Ensure-Server -Port 4321
Ensure-Server -Port 4322 -DataDir (Join-Path $root "data-fictional")
