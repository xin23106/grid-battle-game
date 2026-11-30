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
  try {
    $r = Invoke-WebRequest -UseBasicParsing $url -TimeoutSec 10
    return ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500)
  } catch { return $false }
}

function Open-Game([string]$tunnelUrl) {
  $hostName = ([Uri]$tunnelUrl).Host
  $server = [Uri]::EscapeDataString("wss://" + $hostName)
  $url = $gameUrl + "?server=" + $server
  Write-LauncherLog ("Opening " + $url)
  Start-Process $url
}

try {
  $autoProcs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -eq "powershell.exe" -and $_.CommandLine -and
    $_.CommandLine -match "auto-tunnel\.ps1"
  })
  $autoRunning = ($autoProcs.Count -gt 0)
  Write-LauncherLog ("Launcher start; auto-running=" + $autoRunning)

  $tunnelUrl = $null

  if ($autoRunning) {
    $hostName = Get-NetHost
    if ($hostName) {
      $candidate = "https://" + $hostName
      if (Test-PublicUrl $candidate) { $tunnelUrl = $candidate }
    }
    if (-not $tunnelUrl) {
      $latest = Get-LatestTunnelUrl
      if ($latest -and (Test-PublicUrl $latest)) { $tunnelUrl = $latest }
    }
  }

  if (-not $tunnelUrl) {
    $startLength = 0
    try { if (Test-Path $autoLog) { $startLength = (Get-Item $autoLog).Length } } catch { }

    if (-not $autoRunning) {
      Write-LauncherLog "Starting auto-tunnel.ps1"
      Start-Process -FilePath "powershell.exe" `
        -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", $autoScript) `
        -WorkingDirectory $root -WindowStyle Hidden
    } else {
      Write-LauncherLog "Auto-tunnel process is running; waiting for a tunnel URL"
    }

    $deadline = (Get-Date).AddSeconds(180)
    while ((Get-Date) -lt $deadline) {
      Start-Sleep -Seconds 2
      $text = ""
      try { if (Test-Path $autoLog) { $text = [System.IO.File]::ReadAllText($autoLog) } } catch { }
      $segment = if ($text.Length -gt $startLength) { $text.Substring($startLength) } else { "" }
      $found = [regex]::Matches($segment, 'Tunnel URL:\s*(https://[^\s]+)')
      if ($found.Count -gt 0) {
        $tunnelUrl = $found[$found.Count - 1].Groups[1].Value
        break
      }
      if ($segment -match "ERROR:") { break }
    }
  }

  if (-not $tunnelUrl) {
    throw "Tunnel startup timed out. Check auto-tunnel.log for details."
  }

  $reachable = $false
  for ($i = 0; $i -lt 30; $i++) {
    if (Test-PublicUrl $tunnelUrl) { $reachable = $true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $reachable) {
    throw "Tunnel was created but is not reachable yet: $tunnelUrl"
  }

  Write-LauncherLog ("Tunnel ready: " + $tunnelUrl)
  Open-Game $tunnelUrl
} catch {
  Write-LauncherLog ("ERROR: " + $_.Exception.Message)
  Show-LauncherError ("Unable to open the tunnel." + [Environment]::NewLine + [Environment]::NewLine + $_.Exception.Message + [Environment]::NewLine + [Environment]::NewLine + "Log: " + $launcherLog)
}
