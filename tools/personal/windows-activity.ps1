param(
  [Parameter(Mandatory=$true)][string]$DataDirectory,
  [string]$Export
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Path $DataDirectory -Force | Out-Null
$statePath = Join-Path $DataDirectory 'windows-activity.json'
if ($Export) {
  if (-not (Test-Path $statePath)) { throw 'No activity data has been collected.' }
  $snapshot = Get-Content $statePath -Raw | ConvertFrom-Json
  $rows = @($snapshot.intervals | Where-Object { $_.end -ge [DateTimeOffset]::UtcNow.AddDays(-7).ToUnixTimeMilliseconds() })
  @{version = 1; intervals = $rows} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $Export -Encoding UTF8
  return
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PlanrWindow {
  [StructLayout(LayoutKind.Sequential)] public struct LastInput { public uint Size, Tick; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput info);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint process);
  public static int Foreground() {
    uint process;
    GetWindowThreadProcessId(GetForegroundWindow(), out process);
    return (int)process;
  }
  public static bool Idle() {
    var info = new LastInput { Size = 8 };
    return GetLastInputInfo(ref info) && unchecked((uint)Environment.TickCount - info.Tick) >= 60000;
  }
}
'@
# One collector per data folder. The OS releases the handle when the process exits.
$lockPath = Join-Path $DataDirectory 'windows-activity.lock'
$lock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
try {
  if (Test-Path $statePath) {
    $state = Get-Content $statePath -Raw | ConvertFrom-Json
  } else {
    $state = [pscustomobject]@{device = [guid]::NewGuid().ToString(); intervals = @()}
  }
  $rows = [Collections.Generic.List[object]]::new()
  foreach ($row in @($state.intervals)) { if ($null -ne $row) { $rows.Add($row) } }
  $previousLabel = $null
  $previousSource = $null
  $last = 0
  $lastWrite = 0
  $tempPath = $statePath + '.tmp'
  while ($true) {
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $label = $null
    $source = 'windows'
    if ([PlanrWindow]::Idle()) {
      $label = '자리 비움'
      $source = 'idle'
    } else {
      $processId = [PlanrWindow]::Foreground()
      if ($processId -gt 0) {
        $app = Get-Process -Id $processId -ErrorAction SilentlyContinue
        if ($app -and $app.ProcessName -notin @('chrome', 'LogonUI', 'LockApp', 'ConsentUI', 'CredentialUIBroker', '1Password', 'Bitwarden', 'KeePass')) {
          $label = $app.ProcessName
        }
      }
    }
    if ($previousLabel -and $now -gt $last -and $now - $last -le 12000) {
      $latest = if ($rows.Count) { $rows[$rows.Count - 1] } else { $null }
      if ($latest -and $latest.label -eq $previousLabel -and $latest.source -eq $previousSource -and $latest.end -eq $last) {
        $latest.end = $now
      } else {
        $rows.Add([pscustomobject]@{id=[guid]::NewGuid().ToString(); device=$state.device; label=$previousLabel; source=$previousSource; start=$last; end=$now})
      }
    }
    $last = $now
    if ($label -ne $previousLabel -or $source -ne $previousSource -or $now - $lastWrite -ge 30000) {
      $cutoff = $now - 604800000
      $rows.RemoveAll([Predicate[object]]{ param($row) $row.end -le $cutoff }) | Out-Null
      @{device=$state.device; intervals=@($rows.ToArray())} | ConvertTo-Json -Depth 4 -Compress | Set-Content -LiteralPath $tempPath -Encoding UTF8
      if (Test-Path $statePath) {
        [IO.File]::Replace($tempPath, $statePath, $null)
      } else {
        [IO.File]::Move($tempPath, $statePath)
      }
      $lastWrite = $now
    }
    $previousLabel = $label
    $previousSource = $source
    Start-Sleep -Seconds 5
  }
} finally {
  $lock.Dispose()
}
