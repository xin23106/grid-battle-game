$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$autoScript = Join-Path $root "auto-tunnel.ps1"
$autoLog = Join-Path $root "auto-tunnel.log"
$netPath = Join-Path $root "net.js"
$launcherLog = Join-Path $root "one-click-tunnel.log"
$gameUrl = "https://xin23106.github.io/grid-battle-game/"

function Write-LauncherLog([string]$message) {
  try {
    $line = "{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $message
    [System.IO.File]::AppendAllText($launcherLog, $line + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))
  } catch { }
}

function Show-LauncherError([string]$message) {
  try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop
    [System.Windows.Forms.MessageBox]::Show(
      $message,
      "Grid Battle Tunnel",
      [System.Windows.Forms.MessageBoxButtons]::OK,
      [System.Windows.Forms.MessageBoxIcon]::Error
    ) | Out-Null
  } catch { }
}

function Get-NetHost {
  try {
    $text = [System.IO.File]::ReadAllText($netPath)
    if ($text -match 'const CLOUD_SERVER\s*=\s*"wss://([^"]+)"') { return $Matches[1] }
  } catch { }
  return $null
}

function Get-LatestTunnelUrl {
  try {
    if (-not (Test-Path $autoLog)) { return $null }
    $text = [System.IO.File]::ReadAllText($autoLog)
    $found = [regex]::Matches($text, 'Tunnel URL:\s*(https://[^\s]+)')
    if ($found.Count -gt 0) { return $found[$found.Count - 1].Groups[1].Value }
  } catch { }
  return $null
}

function Test-PublicUrl([string]$url) {
  if (-not $url) { return $false }
  try {
    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
    if ($curl) {
      $code = (& $curl.Source -s -o NUL -w "%{http_code}" --noproxy "*" --max-time 12 $url 2>$null)
      if ($LASTEXITCODE -eq 0 -and ([string]$code).Trim() -match '^[23]\d\d$') { return $true }
      return $false
    }
    $r = Invoke-WebRequest -UseBasicParsing $url -TimeoutSec 10
    return ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500)
  } catch { return $false }
}

function Get-AutoProcesses {
  return @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -eq "powershell.exe" -and $_.CommandLine -and
    $_.CommandLine -match "-File\s+.*auto-tunnel\.ps1"
  })
}

function Stop-StaleTunnel {
  $procs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    ($_.Name -eq "powershell.exe" -and $_.CommandLine -and $_.CommandLine -match "-File\s+.*auto-tunnel\.ps1") -or
    ($_.Name -match "cloudflared" -and $_.CommandLine -and $_.CommandLine -match "--url\s+http://localhost:3000") -or
    ($_.Name -eq "ssh.exe" -and $_.CommandLine -and $_.CommandLine -match "serveo\.net")
  })
  foreach ($p in $procs) {
    Write-LauncherLog ("Stopping stale process " + $p.ProcessId + " (" + $p.Name + ")")
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
  if ($procs.Count -gt 0) { Start-Sleep -Seconds 2 }
}

function Start-AutoTunnel {
  Write-LauncherLog "Starting auto-tunnel.ps1"
  Start-Process -FilePath "powershell.exe" `
    -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", $autoScript) `
    -WorkingDirectory $root -WindowStyle Hidden
}

function Wait-ForTunnelReady([long]$startLength, [int]$timeoutSeconds) {
  $deadline = (Get-Date).AddSeconds($timeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 2
    $text = ""
    try { if (Test-Path $autoLog) { $text = [System.IO.File]::ReadAllText($autoLog) } } catch { }
    if ($text.Length -le $startLength) { continue }
    $segment = $text.Substring($startLength)
    if ($segment -match "ERROR:") { return $null }
    if ($segment -match "Monitoring tunnel") {
      $latest = Get-LatestTunnelUrl
      if ($latest) { return $latest }
      $hostName = Get-NetHost
      if ($hostName) { return "https://" + $hostName }
    }
  }
  return $null
}

function Wait-UntilReachable([string]$url, [int]$timeoutSeconds) {
  $deadline = (Get-Date).AddSeconds($timeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-PublicUrl $url) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}

function Start-KeepAwake {
  $keepAwakeScript = Join-Path $root "tunnel-keepawake.ps1"
  if (-not (Test-Path $keepAwakeScript)) { return }
  $existing = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -eq "powershell.exe" -and $_.CommandLine -and
    $_.CommandLine -match "-File\s+.*tunnel-keepawake\.ps1"
  })
  if ($existing.Count -eq 0) {
    Write-LauncherLog "Starting tunnel keep-awake monitor"
    Start-Process -FilePath "powershell.exe" `
      -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", $keepAwakeScript) `
      -WorkingDirectory $root -WindowStyle Hidden
  }
}

function Open-Game([string]$tunnelUrl) {
  Start-KeepAwake
  $hostName = ([Uri]$tunnelUrl).Host
  $server = [Uri]::EscapeDataString("wss://" + $hostName)
  $url = $gameUrl + "?server=" + $server
  Write-LauncherLog ("Opening " + $url)
  Start-Process $url
}

$mutex = [System.Threading.Mutex]::new($false, "Local\GridBattleOneClick")
if (-not $mutex.WaitOne(0)) { exit 0 }

try {
  $autoProcesses = @(Get-AutoProcesses)
  $autoRunning = ($autoProcesses.Count -gt 0)
  Write-LauncherLog ("Launcher start; auto-running=" + $autoRunning)

  $currentHost = Get-NetHost
  $currentUrl = if ($currentHost) { "https://" + $currentHost } else { $null }

  # If the currently published tunnel works, open right away.
  if (Test-PublicUrl $currentUrl) {
    Write-LauncherLog ("Existing tunnel is healthy: " + $currentUrl)
    Open-Game $currentUrl
    return
  }

  # A tunnel may just be starting. Give it a short grace period.
  if ($autoRunning) {
    for ($i = 0; $i -lt 10; $i++) {
      Start-Sleep -Seconds 1
      $latest = Get-LatestTunnelUrl
      if ($latest -and (Test-PublicUrl $latest)) {
        Write-LauncherLog ("Tunnel became healthy: " + $latest)
        Open-Game $latest
        return
      }
    }
    Write-LauncherLog "Auto-tunnel is running but its tunnel is unhealthy; restarting it"
  } else {
    Write-LauncherLog "Auto-tunnel is not running; starting a fresh tunnel"
  }

  $startLength = 0
  try { if (Test-Path $autoLog) { $startLength = (Get-Item $autoLog).Length } } catch { }

  Stop-StaleTunnel
  Start-AutoTunnel
  $tunnelUrl = Wait-ForTunnelReady $startLength 200

  if ($tunnelUrl -and (Wait-UntilReachable $tunnelUrl 30)) {
    Write-LauncherLog ("Tunnel ready: " + $tunnelUrl)
    Open-Game $tunnelUrl
    return
  }

  # One automatic retry covers a quick tunnel that was created but never
  # actually connected, or a stale Serveo session.
  Write-LauncherLog "First fresh tunnel did not become reachable; retrying once"
  $startLength = 0
  try { if (Test-Path $autoLog) { $startLength = (Get-Item $autoLog).Length } } catch { }

  Stop-StaleTunnel
  Start-AutoTunnel
  $tunnelUrl = Wait-ForTunnelReady $startLength 200

  if ($tunnelUrl -and (Wait-UntilReachable $tunnelUrl 45)) {
    Write-LauncherLog ("Tunnel ready after retry: " + $tunnelUrl)
    Open-Game $tunnelUrl
    return
  }

  throw "Tunnel startup failed twice. Check auto-tunnel.log and one-click-tunnel.log."
} catch {
  Write-LauncherLog ("ERROR: " + $_.Exception.Message)
  Show-LauncherError ("Unable to open the tunnel." + [Environment]::NewLine + [Environment]::NewLine + $_.Exception.Message + [Environment]::NewLine + [Environment]::NewLine + "Log: " + $launcherLog)
} finally {
  try { $mutex.ReleaseMutex() } catch { }
  try { $mutex.Dispose() } catch { }
}
