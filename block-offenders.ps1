# --- Configuration ---
$resultsPath = Join-Path -Path (Get-Location) -ChildPath "test-results.json"
$blockLogPath = Join-Path -Path (Get-Location) -ChildPath "blocked-ips.log"
$allowLocalRanges = @('127.0.0.1','::1')
$localRangePatterns = @('^10\.', '^172\.(1[6-9]|2[0-9]|3[0-1])\.', '^192\.168\.', '^127\.', '^::1$')

$maliciousPatterns = @(
  '<script', 'UNION\s+SELECT', "DROP\s+TABLE", "'\s*OR\s*'1'\s*=\s*'1",
  "\$ne", "sleep\(", "phpinfo\(", "<?=\s*phpinfo", "/\*", "--\s*$",
  "OR 1=1", "alert\(", "<iframe", "eval\(", "UNION SELECT NULL"
)

function Test-IsAdmin {
  try {
    $current = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($current)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  } catch { return $false }
}

# --- Ensure log file exists ---
if (-not (Test-Path $blockLogPath)) { New-Item -Path $blockLogPath -ItemType File -Force | Out-Null }

# --- Auto-create placeholder test-results.json if missing ---
if (-not (Test-Path $resultsPath)) {
    Write-Host "$resultsPath not found. Creating placeholder test-results.json..." -ForegroundColor Yellow
    $placeholder = @(
        @{ name = "XSS Test"; requestBody = "<script>alert('xss')</script>"; responseStatus = "200"; requestHeaders = @{ "x-forwarded-for" = "8.8.8.8" } },
        @{ name = "SQLi Test"; requestBody = "UNION SELECT NULL"; responseStatus = "200"; requestHeaders = @{ "x-forwarded-for" = "1.2.3.4" } }
    ) | ConvertTo-Json -Depth 5
    $placeholder | Set-Content -Path $resultsPath -Encoding UTF8
    Write-Host "Placeholder test-results.json created." -ForegroundColor Green
}

# --- Load results ---
try {
  $resultsRaw = Get-Content $resultsPath -Raw | ConvertFrom-Json -ErrorAction Stop
} catch {
  Write-Host "Failed to read/parse $resultsPath : $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

$results = if ($resultsRaw -is [System.Collections.IEnumerable]) { $resultsRaw } else { @($resultsRaw) }
Write-Host "Loaded $($results.Count) result entries from $resultsPath."

# --- Detect suspicious entries ---
$suspicious = @()
foreach ($r in $results) {
  $bodyStr = ""
  try {
      if ($r.requestBody -ne $null) { $bodyStr = [string]$r.requestBody }
      elseif ($r.requestBodyRaw -ne $null) { $bodyStr = [string]$r.requestBodyRaw }
      elseif ($r.responseBody -ne $null) { $bodyStr = [string]$r.responseBody }
  } catch { $bodyStr = "" }

  $isMalicious = $false
  foreach ($pat in $maliciousPatterns) {
    if ($bodyStr -match $pat -or ($r.name -as [string]) -match $pat) { $isMalicious = $true; break }
  }

  if (-not $isMalicious) {
    $nameLower = ($r.name -as [string]).ToLower()
    $status = $r.responseStatus -as [string]
    if (($nameLower -match 'xss|sqli|nosql|waf') -and ($status -and $status -match '200')) { $isMalicious = $true }
  }

  if ($isMalicious) { $suspicious += $r }
}

if ($suspicious.Count -eq 0) {
  Write-Host "No suspicious entries detected by heuristics." -ForegroundColor Green
  exit 0
}

Write-Host "Detected $($suspicious.Count) suspicious entries. Attempting to locate source IPs..." -ForegroundColor Yellow

# --- Collect candidate IPs ---
$foundIPs = @()
foreach ($r in $suspicious) {
  # Extract from headers
  if ($r.requestHeaders) {
    foreach ($hk in @('x-forwarded-for','x-real-ip','remote_addr','client-ip')) {
      if ($r.requestHeaders.$hk) {
        foreach ($ipCandidate in ($r.requestHeaders.$hk -split ',\s*')) {
          if ($ipCandidate -match '^\d{1,3}(\.\d{1,3}){3}$') { $foundIPs += $ipCandidate.Trim() }
        }
      }
    }
  }
}

$foundIPs = $foundIPs | Sort-Object -Unique

# --- Attempt log scan if no IPs found ---
if ($foundIPs.Count -eq 0) {
    $logPath = Read-Host "No IPs found. Enter server access log path to scan (or press Enter to skip)"
    if ($logPath -and (Test-Path $logPath)) {
        Write-Host "Scanning log $logPath for suspicious requests..."
        foreach ($r in $suspicious) {
            $needle = $r.requestBody -as [string]
            if (-not $needle) { $needle = $r.responseBody -as [string] }
            if ($needle.Length -gt 80) { $needle = $needle.Substring(0,80) }
            $lines = Select-String -Path $logPath -Pattern [regex]::Escape($needle) -SimpleMatch -ErrorAction SilentlyContinue
            foreach ($lineMatch in $lines | Select-Object -Unique) {
                if ($lineMatch -match '(\d{1,3}(?:\.\d{1,3}){3})') { $foundIPs += $matches[1] }
            }
        }
        $foundIPs = $foundIPs | Sort-Object -Unique
        Write-Host "Found IPs from log: $($foundIPs -join ', ')" -ForegroundColor Green
    }
}

# --- Auto-block offending IPs ---
if ($foundIPs.Count -eq 0) {
    Write-Host "No offending IPs to block." -ForegroundColor Yellow
} else {
    $admin = Test-IsAdmin
    foreach ($ip in $foundIPs) {
        # Skip local/private ranges
        $isLocal = $false
        foreach ($p in $localRangePatterns) { if ($ip -match $p) { $isLocal = $true; break } }
        if ($isLocal) { Write-Host "Skipping local/private IP $ip." -ForegroundColor Yellow; continue }

        $ruleName = "BlockBadIP_$($ip)"
        $ruleCmd = "New-NetFirewallRule -DisplayName '$ruleName' -Direction Inbound -Action Block -RemoteAddress $($ip) -Description 'Blocked by block-offenders.ps1'"

        if ($admin) {
            try {
                Invoke-Expression $ruleCmd
                $logLine = "{0} | BLOCKED | {1} | RULE: {2}" -f (Get-Date -Format o), $ip, $ruleName
                Add-Content -Path $blockLogPath -Value $logLine
                Write-Host ("Blocked {0} and logged to {1}" -f $ip, $blockLogPath) -ForegroundColor Green
            } catch {
                Write-Host ("Failed to block {0}: {1}" -f $ip, $_.Exception.Message) -ForegroundColor Red
            }
        } else {
            Write-Host "Not running as Admin. Cannot auto-block $ip." -ForegroundColor Yellow
            Write-Host "Run the following in elevated PowerShell:" -ForegroundColor Cyan
            Write-Host "  $ruleCmd"
        }
    }
}

Write-Host "`nDone. Review $blockLogPath for record of blocked IPs." -ForegroundColor Green
