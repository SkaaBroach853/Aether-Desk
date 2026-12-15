$ErrorActionPreference = 'Stop'
$testRoot = Join-Path 'D:\AetherDesk\storage\cache' ('portable-smoke-' + [Guid]::NewGuid().ToString('N'))
$portableTemp = Join-Path $testRoot 'tmp'
New-Item -ItemType Directory -Path $portableTemp -Force | Out-Null
$env:TEMP = $portableTemp
$env:TMP = $portableTemp
$env:AETHER_TEST = '1'
$env:AETHER_STORAGE = $testRoot
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
$started = [DateTime]::UtcNow
$launcher = Start-Process -FilePath 'D:\AetherDesk\release\AetherDesk-Portable.exe' -PassThru -WindowStyle Hidden
$log = Join-Path $testRoot 'logs\app.log'
$ready = $false
while (([DateTime]::UtcNow - $started).TotalSeconds -lt 50) {
  if ((Test-Path -LiteralPath $log) -and ((Get-Content -LiteralPath $log -Raw) -match 'Workspace ready')) { $ready = $true; break }
  if ($launcher.HasExited) { break }
  Start-Sleep -Milliseconds 250
}
$prefix = [IO.Path]::GetFullPath($portableTemp).TrimEnd('\') + '\'
$runtime = @(Get-Process -Name 'Aether Desk' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and [IO.Path]::GetFullPath($_.Path).StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -and $_.MainWindowHandle -ne 0 })
foreach ($process in $runtime) { [void]$process.CloseMainWindow() }
$exited = $launcher.WaitForExit(20000)
$result = [ordered]@{ storage = $testRoot; ready = $ready; runtimeWindows = $runtime.Count; launcherExited = $exited; exitCode = $(if ($exited) { $launcher.ExitCode } else { $null }); elapsedSeconds = [Math]::Round(([DateTime]::UtcNow - $started).TotalSeconds,2) }
$result | ConvertTo-Json | Set-Content -LiteralPath 'D:\AetherDesk\storage\logs\portable-smoke.json' -Encoding UTF8
$result | ConvertTo-Json
if (-not $ready -or -not $exited -or $launcher.ExitCode -ne 0) { throw 'Portable launch verification failed; see portable-smoke.json.' }
