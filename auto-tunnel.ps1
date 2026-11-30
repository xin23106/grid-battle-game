$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$logPath = Join-Path $root "auto-tunnel.log"
$cfPath = Join-Path $root "tools\cloudflared.exe"
$cfLog = Join-Path $root "auto-tunnel-cloudflared.log"
$cfCmd = Join-Path $root "auto-tunnel-cloudflared.cmd"
$serverOut = Join-Path $root "auto-tunnel-server.out.log"
$serverErr = Join-Path $root "auto-tunnel-server.err.log"

function Write-Log([string]$message) {
  try {
    $line = "{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $message
    [System.IO.File]::AppendAllText($logPath, $line + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))
  } catch { }
}
function Get-RegistryProxy {
  try {
    $p = Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings" -ErrorAction Stop
    if ([int]$p.ProxyEnable -ne 1 -or [string]::IsNullOrWhiteSpace($p.ProxyServer)) { return $null }
    $raw = [string]$p.ProxyServer
    if ($raw -match "(?:https?=)?([^;]+)") { $raw = $Matches[1] }
    $raw = $raw.Trim()
    if ($raw -and $raw -notmatch "^https?://") { $raw = "http://" + $raw }
    return $raw
  } catch { return $null }
}
function Test-Server {
  try {
    $r = Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:3000" -TimeoutSec 3
    return ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500)
  } catch { return $false }
}

$mutex = [System.Threading.Mutex]::new($false, "Local\GridBattleAutoTunnel")
if (-not $mutex.WaitOne(0)) {
  Write-Log "Another auto-tunnel instance is already running; exiting"
  exit 0
}

Write-Log "=== Auto tunnel startup begin ==="
try {
  if (-not (Test-Path $cfPath)) { throw "cloudflared not found: $cfPath" }
  $node = Get-Command node.exe -ErrorAction Stop
  $git = Get-Command git.exe -ErrorAction Stop

  # Start the authoritative game server when it is not already listening.
  if (-not (Test-Server)) {
    Write-Log "Starting game server"
    Start-Process -FilePath $node.Source -ArgumentList "server.js" -WorkingDirectory (Join-Path $root "server") `
      -WindowStyle Hidden -RedirectStandardOutput $serverOut -RedirectStandardError $serverErr
    $ok = $false
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 500
      if (Test-Server) { $ok = $true; break }
    }
    if (-not $ok) { Write-Log "Game server did not answer in time (continuing)" }
  } else {
    Write-Log "Game server already running"
  }

  # Reuse an already-running healthy tunnel so repeated runs do not provoke
  # Cloudflare quick-tunnel rate limits (HTTP 429).
  $existing = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -match "cloudflared" -and $_.CommandLine -and
    $_.CommandLine -match "--url\s+http://localhost:3000"
  })
  $currentHost = $null
  try {
    $netNow = [System.IO.File]::ReadAllText((Join-Path $root "net.js"))
    if ($netNow -match 'const CLOUD_SERVER\s*=\s*"wss://([^"]+)"') { $currentHost = $Matches[1] }
  } catch { }
  $url = $null
  if ($existing.Count -gt 0 -and $currentHost) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing ("https://" + $currentHost) -TimeoutSec 8
      if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500) {
        $url = "https://" + $currentHost
        Write-Log ("Reusing healthy tunnel: " + $url)
      }
    } catch { }
  }

  if (-not $url) {
    # Only replace the project's temporary tunnel, not unrelated cloudflared processes.
    $existing | ForEach-Object {
      Write-Log ("Stopping old cloudflared PID " + $_.ProcessId)
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Milliseconds 700

    # Quick tunnels can transiently answer HTTP 429; retry with a pause.
    # Start through a small relative-path .cmd wrapper: cmd's redirection allows
    # the log to be read while cloudflared is running, unlike Start-Process redirects.
    $cfWrapper = "@echo off`r`ntools\cloudflared.exe tunnel --url http://localhost:3000 --no-autoupdate > auto-tunnel-cloudflared.log 2>&1`r`n"
    for ($attempt = 1; $attempt -le 5; $attempt++) {
      [System.IO.File]::WriteAllText($cfCmd, $cfWrapper, [System.Text.ASCIIEncoding]::new())
      Remove-Item $cfLog -Force -ErrorAction SilentlyContinue
      Write-Log ("Starting cloudflared (attempt " + $attempt + "/5)")
      $cf = Start-Process -FilePath $cfCmd -WorkingDirectory $root -WindowStyle Hidden -PassThru

      for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Milliseconds 750
        $text = ""
        try { if (Test-Path $cfLog) { $text = [System.IO.File]::ReadAllText($cfLog) } } catch { }
        if ($text -match "https://([a-z0-9][a-z0-9-]*\.trycloudflare\.com)") {
          $url = $Matches[0]
          break
        }
        if ($cf.HasExited) { break }
      }
      if ($url) { break }
      $tail = ""
      try { if (Test-Path $cfLog) { $tail = ([System.IO.File]::ReadAllText($cfLog) -split "`r?`n" | Select-Object -Last 3) -join " | " } } catch { }
      Write-Log ("cloudflared attempt " + $attempt + " failed: " + $tail)
      if (-not $cf.HasExited) { & taskkill.exe /PID $cf.Id /T /F 2>&1 | Out-Null }
      Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -match "cloudflared" -and $_.CommandLine -and
        $_.CommandLine -match "--url\s+http://localhost:3000"
      } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
      if ($attempt -lt 5) { Start-Sleep -Seconds 45 }
    }
  }
  if (-not $url) { throw "cloudflared did not produce a quick-tunnel URL after retries" }
  $hostName = ([Uri]$url).Host
  Write-Log "Tunnel URL: $url"

  # Wait for the public endpoint (best effort; cloudflared may still be connecting).
  $reachable = $false
  for ($i = 0; $i -lt 25; $i++) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing $url -TimeoutSec 5
      if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500) { $reachable = $true; break }
    } catch { }
    Start-Sleep -Seconds 1
  }
  Write-Log "Tunnel reachable: $reachable"

  # Point the static client at this tunnel and bump net.js cache version.
  $netPath = Join-Path $root "net.js"
  $indexPath = Join-Path $root "index.html"
  $netText = [System.IO.File]::ReadAllText($netPath)
  if ($netText -notmatch 'const CLOUD_SERVER\s*=\s*"wss://[^"]+";') {
    throw "Could not find CLOUD_SERVER in net.js"
  }
  $netNew = [regex]::Replace($netText, 'const CLOUD_SERVER\s*=\s*"wss://[^"]+";', ('const CLOUD_SERVER = "wss://' + $hostName + '";'))
  if ($netNew -ne $netText) {
    [System.IO.File]::WriteAllText($netPath, $netNew, [System.Text.UTF8Encoding]::new($false))
    $indexText = [System.IO.File]::ReadAllText($indexPath)
    if ($indexText -match "net\.js\?v=(\d+)") {
      $next = [int]$Matches[1] + 1
      $indexNew = [regex]::Replace($indexText, "net\.js\?v=\d+", ("net.js?v=" + $next))
    } else {
      $indexNew = $indexText -replace "net\.js", "net.js?v=1"
    }
    [System.IO.File]::WriteAllText($indexPath, $indexNew, [System.Text.UTF8Encoding]::new($false))
    Write-Log "Updated net.js and bumped cache version"
  } else {
    Write-Log "net.js already points at this tunnel"
  }

  # Commit only the network pointer files and publish when possible.
  $env:GIT_TERMINAL_PROMPT = "0"
  & $git.Source -C $root add net.js index.html 2>&1 | ForEach-Object { Write-Log ("git add: " + $_) }
  & $git.Source -C $root diff --cached --quiet
  $hasChanges = ($LASTEXITCODE -ne 0)
  if ($hasChanges) {
    & $git.Source -C $root commit -m "chore(net): auto refresh tunnel" 2>&1 | ForEach-Object { Write-Log ("git commit: " + $_) }
  } else {
    Write-Log "No net.js/index.html changes to commit"
  }

  $proxy = Get-RegistryProxy
  Write-Log ("Push proxy: " + ($(if ($proxy) { $proxy } else { "direct" })))
  $pushed = $false
  for ($attempt = 1; $attempt -le 8; $attempt++) {
    if ($proxy) {
      $gitArgs = @("-C", $root, "-c", ("http.proxy=" + $proxy), "-c", ("https.proxy=" + $proxy), "push", "origin", "main")
    } else {
      $gitArgs = @("-C", $root, "push", "origin", "main")
    }
    $pushOutput = (& $git.Source @gitArgs 2>&1 | Out-String)
    if ($LASTEXITCODE -eq 0) { $pushed = $true; Write-Log "Git push succeeded"; break }
    Write-Log ("Git push attempt " + $attempt + " failed: " + $pushOutput.Trim())
    # If a configured proxy is not ready yet, alternate direct attempts.
    if ($attempt -eq 4) { $proxy = $null; Write-Log "Switching to direct push attempts" }
    Start-Sleep -Seconds 15
  }
  if (-not $pushed) { Write-Log "WARNING: tunnel is live locally, but GitHub push failed. Pages keeps the previous URL." }
  Write-Log "=== Auto tunnel startup done ==="
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
} finally {
  try { $mutex.ReleaseMutex() } catch { }
  try { $mutex.Dispose() } catch { }
}
