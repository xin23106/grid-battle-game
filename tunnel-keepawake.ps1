$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$logPath = Join-Path $root "tunnel-keepawake.log"

function Write-KeepAwakeLog([string]$message) {
  try {
    $line = "{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $message
    [System.IO.File]::AppendAllText($logPath, $line + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))
  } catch { }
}

function Test-TunnelProcess {
  $procs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    ($_.Name -match "cloudflared" -and $_.CommandLine -and $_.CommandLine -match "--url\s+http://localhost:3000") -or
    ($_.Name -eq "ssh.exe" -and $_.CommandLine -and $_.CommandLine -match "serveo\.net")
  })
  return ($procs.Count -gt 0)
}

$signature = @"
using System;
using System.Runtime.InteropServices;
public static class PowerKeepAwake {
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern uint SetThreadExecutionState(uint esFlags);
}
"@
try { Add-Type -TypeDefinition $signature -ErrorAction Stop } catch { }

$ES_CONTINUOUS = [uint32]2147483648
$ES_KEEP_AWAKE = [uint32]2147483649

$mutex = [System.Threading.Mutex]::new($false, "Local\GridBattleKeepAwake")
if (-not $mutex.WaitOne(0)) {
  Write-KeepAwakeLog "Another keep-awake instance is already running; exiting"
  exit 0
}

$active = $false
try {
  # Give a just-started tunnel a moment to appear.
  for ($i = 0; $i -lt 5; $i++) {
    if (Test-TunnelProcess) { break }
    Start-Sleep -Seconds 1
  }
  if (-not (Test-TunnelProcess)) {
    Write-KeepAwakeLog "No tunnel process found; sleep is not blocked"
    exit 0
  }

  $result = [PowerKeepAwake]::SetThreadExecutionState($ES_KEEP_AWAKE)
  if ($result -eq 0) {
    Write-KeepAwakeLog "SetThreadExecutionState failed"
    exit 1
  }
  $active = $true
  Write-KeepAwakeLog "System sleep blocked while tunnel is running"

  while ($true) {
    Start-Sleep -Seconds 15
    if (-not (Test-TunnelProcess)) {
      Write-KeepAwakeLog "Tunnel process ended; releasing sleep block"
      break
    }
  }
} catch {
  Write-KeepAwakeLog ("ERROR: " + $_.Exception.Message)
} finally {
  if ($active) {
    try { [void][PowerKeepAwake]::SetThreadExecutionState($ES_CONTINUOUS) } catch { }
  }
  try { $mutex.ReleaseMutex() } catch { }
  try { $mutex.Dispose() } catch { }
}
