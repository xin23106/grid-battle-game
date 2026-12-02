$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$logPath = Join-Path $root "auto-tunnel.log"
$cfPath = Join-Path $root "tools\cloudflared.exe"
$cfLog = Join-Path $root "auto-tunnel-cloudflared.log"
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
function Start-KeepAwake {
  $keepAwakeScript = Join-Path $root "tunnel-keepawake.ps1"
  if (-not (Test-Path $keepAwakeScript)) { return }
  $existing = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -eq "powershell.exe" -and $_.CommandLine -and
    $_.CommandLine -match "-File\s+.*tunnel-keepawake\.ps1"
  })
  if ($existing.Count -eq 0) {
    Write-Log "Starting tunnel keep-awake monitor"
    Start-Process -FilePath "powershell.exe" `
      -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", $keepAwakeScript) `
      -WorkingDirectory $root -WindowStyle Hidden
  }
}
function Test-PublicTunnel([string]$targetUrl) {
  if (-not $targetUrl) { return $false }
  try {
    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
    if ($curl) {
      $code = (& $curl.Source -s -o NUL -w "%{http_code}" --noproxy "*" --max-time 15 $targetUrl 2>$null)
      if ($LASTEXITCODE -eq 0 -and ([string]$code).Trim() -match '^[23]\d\d$') { return $true }
      return $false
    }
    $r = Invoke-WebRequest -UseBasicParsing $targetUrl -TimeoutSec 12
    return ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500)
  } catch { return $false }
}
function Wait-TunnelReachable([string]$targetUrl, [int]$seconds) {
  for ($i = 0; $i -lt $seconds; $i++) {
    if (Test-PublicTunnel $targetUrl) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}
function Start-ServeoTunnel {
  $ssh = Get-Command ssh.exe -ErrorAction SilentlyContinue
  if (-not $ssh) {
    Write-Log "SSH not found; Serveo fallback unavailable"
    return $null
  }
  Write-Log "Falling back to Serveo"
  $knownHosts = Join-Path $env:TEMP "gridbattle_known_hosts_serveo"
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    Remove-Item $cfLog -Force -ErrorAction SilentlyContinue
    Write-Log ("Starting Serveo over SSH (attempt " + $attempt + "/2)")
    $sshArgs = '-T -o StrictHostKeyChecking=no -o UserKnownHostsFile="' + $knownHosts + '" -o ServerAliveInterval=30 -R 80:127.0.0.1:3000 serveo.net'
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $env:ComSpec
    $psi.Arguments = '/d /s /c "' + $ssh.Source + " " + $sshArgs + ' 2>&1"'
    $psi.WorkingDirectory = $root
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $false
    $serveo = New-Object System.Diagnostics.Process
    $serveo.StartInfo = $psi
    [void]$serveo.Start()

    $foundUrl = $null
    while (-not $serveo.HasExited) {
      $line = $serveo.StandardOutput.ReadLine()
      if ($null -eq $line) { break }
      try { [System.IO.File]::AppendAllText($cfLog, $line + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false)) } catch { }
      if ($line -match "https://([a-z0-9][a-z0-9.-]*\.(?:serveousercontent\.com|serveo\.net))") {
        $foundUrl = $Matches[0]
        break
      }
    }
    if ($foundUrl) {
      return [pscustomobject]@{ Url = $foundUrl; Proc = $serveo; Reader = $serveo.StandardOutput }
    }
    $tail = ""
    try { if (Test-Path $cfLog) { $tail = ([System.IO.File]::ReadAllText($cfLog) -split "`r?`n" | Select-Object -Last 3) -join " | " } } catch { }
    Write-Log ("Serveo attempt " + $attempt + " failed: " + $tail)
    try {
      if (-not $serveo.HasExited) { & taskkill.exe /PID $serveo.Id /T /F 2>&1 | Out-Null }
      $serveo.Dispose()
    } catch { }
    if ($attempt -lt 2) { Start-Sleep -Seconds 10 }
  }
  return $null
}

$mutex = [System.Threading.Mutex]::new($false, "Local\GridBattleAutoTunnel")
if (-not $mutex.WaitOne(0)) {
  Write-Log "Another auto-tunnel instance is already running; exiting"
  exit 0
}

Write-Log "=== Auto tunnel startup begin (v6) ==="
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
  $cf = $null
  $tunnelProc = $null
  $tunnelReader = $null
  if ($existing.Count -gt 0 -and $currentHost) {
    if (Test-PublicTunnel ("https://" + $currentHost)) {
      $url = "https://" + $currentHost
      Write-Log ("Reusing healthy tunnel: " + $url)
    }
  }

  if (-not $url) {
    # Only replace the project's temporary tunnel, not unrelated cloudflared processes.
    $existing | ForEach-Object {
      Write-Log ("Stopping old cloudflared PID " + $_.ProcessId)
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Milliseconds 700

    # Quick tunnels can transiently answer HTTP 429; retry with a pause.
    # Read cloudflared's stderr pipe directly: redirected log files stay locked
    # until the process exits, so they cannot be tailed while the tunnel runs.
    for ($attempt = 1; $attempt -le 3; $attempt++) {
      Remove-Item $cfLog -Force -ErrorAction SilentlyContinue
      Write-Log ("Starting cloudflared (attempt " + $attempt + "/3)")
      $psi = New-Object System.Diagnostics.ProcessStartInfo
      $psi.FileName = $cfPath
      $psi.Arguments = "tunnel --url http://localhost:3000 --no-autoupdate --protocol http2"
      $psi.WorkingDirectory = $root
      $psi.UseShellExecute = $false
      $psi.CreateNoWindow = $true
      $psi.RedirectStandardError = $true
      $psi.RedirectStandardOutput = $false
      $cf = New-Object System.Diagnostics.Process
      $cf.StartInfo = $psi
      [void]$cf.Start()

      while (-not $cf.HasExited) {
        $line = $cf.StandardError.ReadLine()
        if ($null -eq $line) { break }
        try { [System.IO.File]::AppendAllText($cfLog, $line + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false)) } catch { }
        if ($line -match "https://([a-z0-9][a-z0-9-]*\.trycloudflare\.com)") {
          $url = $Matches[0]
          break
        }
      }
      if ($url) { break }
      $tail = ""
      try { if (Test-Path $cfLog) { $tail = ([System.IO.File]::ReadAllText($cfLog) -split "`r?`n" | Select-Object -Last 3) -join " | " } } catch { }
      Write-Log ("cloudflared attempt " + $attempt + " failed: " + $tail)
      try {
        if (-not $cf.HasExited) { $cf.Kill(); [void]$cf.WaitForExit(3000) }
        $cf.Dispose()
      } catch { }
      $cf = $null
      Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -match "cloudflared" -and $_.CommandLine -and
        $_.CommandLine -match "--url\s+http://localhost:3000"
      } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
      if ($attempt -lt 3) { Start-Sleep -Seconds 25 }
    }
  }
  if ($url -and $cf) {
    $tunnelProc = $cf
    $tunnelReader = $cf.StandardError
  }

  # Serveo fallback only when no system proxy is active. The local proxy used
  # on this machine cannot complete TLS to Serveo's tunnel domain.
  if (-not $url) {
    if (Get-RegistryProxy) {
      Write-Log "Cloudflare failed and a system proxy is active; not using Serveo"
    } else {
      $serveo = Start-ServeoTunnel
      if ($serveo) {
        $url = $serveo.Url
        $tunnelProc = $serveo.Proc
        $tunnelReader = $serveo.Reader
      }
    }
  }
  if (-not $url) { throw "No Cloudflare tunnel URL was produced; net.js was left unchanged" }
  $hostName = ([Uri]$url).Host
  Write-Log "Tunnel URL: $url"

  # Wait for the public endpoint. Do not publish a tunnel that never connected.
  $reachable = Wait-TunnelReachable $url 45
  Write-Log "Tunnel reachable: $reachable"

  # A quick tunnel can be provisioned but never connect. In that case discard
  # it and use Serveo instead of publishing a dead address.
  if (-not $reachable -and $url -match "trycloudflare\.com") {
    if (Get-RegistryProxy) {
      Write-Log "Cloudflare tunnel did not connect and a system proxy is active; not switching to Serveo"
    } else {
      Write-Log "Cloudflare tunnel did not connect; switching to Serveo"
      try {
        if ($tunnelProc -and -not $tunnelProc.HasExited) {
          & taskkill.exe /PID $tunnelProc.Id /T /F 2>&1 | Out-Null
        }
      } catch { }
      $tunnelProc = $null
      $tunnelReader = $null
      $serveo = Start-ServeoTunnel
      if ($serveo) {
        $url = $serveo.Url
        $tunnelProc = $serveo.Proc
        $tunnelReader = $serveo.Reader
        $hostName = ([Uri]$url).Host
        Write-Log "Tunnel URL: $url"
        $reachable = Wait-TunnelReachable $url 45
        Write-Log "Tunnel reachable: $reachable"
      }
    }
  }

  if (-not $reachable) {
    try {
      if ($tunnelProc -and -not $tunnelProc.HasExited) {
        & taskkill.exe /PID $tunnelProc.Id /T /F 2>&1 | Out-Null
      }
    } catch { }
    throw "Tunnel was created but is not reachable; net.js was left unchanged"
  }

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
  Start-KeepAwake
  Write-Log "=== Auto tunnel startup done ==="

  # Keep this process alive so cloudflared's stderr pipe stays connected.
  # Exiting would leave the tunnel alive but unable to log; this also lets us
  # append a readable mirror of its output for troubleshooting.
  if ($tunnelProc -and -not $tunnelProc.HasExited) {
    Write-Log "Monitoring tunnel; leave this process running"
    while (-not $tunnelProc.HasExited) {
      try {
        $line = $tunnelReader.ReadLine()
        if ($null -eq $line) { Start-Sleep -Milliseconds 500; continue }
        try { [System.IO.File]::AppendAllText($cfLog, $line + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false)) } catch { }
      } catch { Start-Sleep -Seconds 1 }
    }
    Write-Log "tunnel process exited"
  }
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
} finally {
  try { $mutex.ReleaseMutex() } catch { }
  try { $mutex.Dispose() } catch { }
}
