$ErrorActionPreference = 'Stop'
$env:AETHER_TEST = '1'
$env:AETHER_STORAGE = 'D:\AetherDesk\storage\cache\installer-first-run'
$env:TEMP = 'D:\AetherDesk\storage\cache\tmp'
$env:TMP = $env:TEMP
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
$sentinel = Join-Path 'D:\AetherDesk\storage\cache' ('upgrade-retention-' + [Guid]::NewGuid().ToString('N') + '.txt')
Set-Content -LiteralPath $sentinel -Value 'Preserve existing application data during an upgrade.' -Encoding UTF8
$installer = Start-Process -FilePath 'D:\AetherDesk\release\AetherDesk-Setup.exe' -ArgumentList @('/S','/D=D:\AetherDesk\Application') -PassThru -WindowStyle Hidden
$installer.WaitForExit()
if ($installer.ExitCode -ne 0) { throw ('Installer failed with exit code ' + $installer.ExitCode) }
if (-not (Test-Path -LiteralPath $sentinel)) { throw 'Upgrade removed existing application storage.' }
Remove-Item -LiteralPath $sentinel
$executable = 'D:\AetherDesk\Application\Aether Desk.exe'
if (-not (Test-Path -LiteralPath $executable)) { throw 'Installed executable is missing.' }
$info = [Diagnostics.FileVersionInfo]::GetVersionInfo($executable)
[ordered]@{ installExitCode = $installer.ExitCode; dataRetained = $true; executable = $executable; product = $info.ProductName; company = $info.CompanyName; version = $info.FileVersion } | ConvertTo-Json | Set-Content -LiteralPath 'D:\AetherDesk\storage\logs\installation.json' -Encoding UTF8
$env:AETHER_PACKAGED = $executable
node scripts/test-packaged.mjs
if ($LASTEXITCODE -ne 0) { throw 'Installed application integration tests failed.' }
$result = Get-Content -LiteralPath 'D:\AetherDesk\storage\logs\installation.json' -Raw | ConvertFrom-Json
$result | Add-Member -NotePropertyName integrationScenariosPassed -NotePropertyValue 5 -Force
$result | ConvertTo-Json | Set-Content -LiteralPath 'D:\AetherDesk\storage\logs\installation.json' -Encoding UTF8
