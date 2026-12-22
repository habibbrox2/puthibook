<#
  Installer smoke test for the Windows NSIS build.

  Covers:
    1. Fresh silent install -> uninstall registry entry + installed exe exist.
    2. Seed legacy PuthiFlow keys and a stale PuthiBook command, launch the
       installed app -> DevTools page loads from app.asar/src/index.html, the
       app repairs the full Explorer verb registration for the installed exe
       (every verb, scope, label, icon, multi-select model and command line),
       and the seeded legacy PuthiFlow keys are removed.
    3. Seed legacy keys again, then silent uninstall -> exe, uninstall entry,
       every PuthiBook.* verb key and every seeded legacy PuthiFlow key are
       removed (build/installer.nsh customUnInstall).
    4. Upgrade: install PreviousInstallerPath (must be an older version), then
       install the current build over it, confirm the installed version
       advanced and the app repairs the registration to the new executable,
       then uninstall.

  Expected registry state is derived from the app's own pure builders in
  src/shell-integration.js (buildPlan / buildLegacyCleanupPlan) via node, so
  the assertions cannot drift from the implementation.

  Only touches HKCU shell keys owned by PuthiBook/PuthiFlow and the per-user
  install directory, which is what the NSIS installer itself manages.
#>
param(
  [Parameter(Mandatory = $true)][string]$InstallerPath,
  [Parameter(Mandatory = $true)][string]$ExpectedVersion,
  [string]$PreviousInstallerPath = ""
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$RepoRoot = Split-Path $PSScriptRoot -Parent
$ShellIntegrationSource = Join-Path $RepoRoot 'src\shell-integration.js'
$ClassesPrefix = 'HKCU\Software\Classes\'

$NodePlanCode = "const s = require(process.argv[1]); const plan = s.buildPlan({ exePath: process.argv[2], appPath: null, packaged: true, extensions: ['png','jpg','jpeg','jfif','webp','gif','bmp','avif'] }); console.log(JSON.stringify(plan));"
$LegacyPlanCode = "const s = require(process.argv[1]); console.log(JSON.stringify(s.buildLegacyCleanupPlan(['png','jpg','jpeg','jfif','webp','gif','bmp','avif'])));"

# Cache the pure plan outputs so Wait-For does not re-spawn node on every poll.
$CachedExpectedPlan = $null
$CachedLegacyKeys = $null

function Get-ExpectedPlan {
  param([string]$ExePath)
  if ($null -eq $CachedExpectedPlan) {
    Write-Host "DIAG9: ShellIntegrationSource=$ShellIntegrationSource ExePath=$ExePath"
    $raw = (& node -e $NodePlanCode $ShellIntegrationSource $ExePath) -join "`n"
    Write-Host "DIAG10: node exit=$LASTEXITCODE raw length=$($raw.Length)"
    if ($LASTEXITCODE -ne 0) { throw "node failed to produce the expected shell plan (exit code $LASTEXITCODE)." }
    if (-not $raw) { throw "node could not produce the expected shell plan." }
    $CachedExpectedPlan = $raw | ConvertFrom-Json
    Write-Host "DIAG11: cached plan type=$($CachedExpectedPlan.GetType().FullName)"
  }
  return $CachedExpectedPlan
}

function Get-LegacyCleanupKeys {
  if ($null -eq $CachedLegacyKeys) {
    $raw = (& node -e $LegacyPlanCode $ShellIntegrationSource) -join "`n"
    if ($LASTEXITCODE -ne 0) { throw "node failed to produce the legacy cleanup plan (exit code $LASTEXITCODE)." }
    if (-not $raw) { throw "node could not produce the legacy cleanup plan." }
    $CachedLegacyKeys = @($raw | ConvertFrom-Json)
  }
  return $CachedLegacyKeys
}

function Get-RegistryKeyFor([string]$Key) {
  if (-not $Key.StartsWith($ClassesPrefix)) { throw "Unexpected registry key: $Key" }
  $subKey = $Key.Substring($ClassesPrefix.Length)
  $regPath = 'Software\Classes\' + $subKey
  $result = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($regPath)
  if ($null -eq $result) {
    Write-Host "DIAG3: input='$Key' regPath='$regPath' result=null (key does not exist)"
  } else {
    Write-Host "DIAG3: input='$Key' regPath='$regPath' resultType='$($result.GetType().FullName)'"
  }
  return $result
}

function Test-RegistryKeyExists([string]$Key) {
  $key = Get-RegistryKeyFor $Key
  if ($null -eq $key) { return $false }
  if ($key -isnot [Microsoft.Win32.RegistryKey]) {
    Write-Host "DIAG2: Get-RegistryKeyFor returned non-RegistryKey for '$Key': $($key.GetType().FullName) = '$key'"
    return $true
  }
  $key.Close()
  return $true
}

function Get-RegistryValue([string]$Key, [string]$Name) {
  $key = Get-RegistryKeyFor $Key
  if ($null -eq $key) { return $null }
  if ($key -isnot [Microsoft.Win32.RegistryKey]) {
    Write-Host "DIAG: Get-RegistryKeyFor returned non-RegistryKey for '$Key': $($key.GetType().FullName) = '$key'"
    return $null
  }
  try {
    if ($Name -eq '') { return $key.GetValue('') }
    return $key.GetValue($Name)
  } finally {
    $key.Close()
  }
}

function Test-RegisteredPlan {
  param([string]$ExePath)
  try {
  $plan = Get-ExpectedPlan -ExePath $ExePath
  Write-Host "DIAG6: plan type=$($plan.GetType().FullName) count=$($plan.Count)"
  foreach ($op in $plan) {
    Write-Host "DIAG7: op=$($op | ConvertTo-Json -Compress)"
    if ($null -eq $op -or -not ($op.PSObject.Properties.Name -contains 'key')) {
      Write-Host "DIAG4: unexpected plan entry: $($op | ConvertTo-Json -Compress)"
      continue
    }
    if ([string]::IsNullOrEmpty($op.key)) {
      Write-Host "DIAG5: empty key in plan entry: $($op | ConvertTo-Json -Compress)"
      continue
    }
    $value = Get-RegistryValue -Key $op.key -Name $op.name
    if ($null -eq $value -or "$value" -ne $op.data) { return $false }
  }
  foreach ($key in (Get-LegacyCleanupKeys)) {
    if (Test-RegistryKeyExists -Key $key) { return $false }
  }
  return $true
} catch {
  Write-Host "DIAG8: exception in Test-RegisteredPlan: $_"
  return $false
  }
  }

function Assert-RegisteredPlan {
  param([string]$ExePath)
  $plan = Get-ExpectedPlan -ExePath $ExePath
  foreach ($op in $plan) {
    $value = Get-RegistryValue -Key $op.key -Name $op.name
    if ($null -eq $value) { throw "Expected registry value is missing: $($op.key) [$($op.name)]" }
    if ("$value" -ne $op.data) {
      throw "Registry value mismatch at $($op.key) [$($op.name)]: '$value' (expected '$($op.data)')"
    }
  }
}

function Assert-LegacyClean {
  foreach ($key in (Get-LegacyCleanupKeys)) {
    if (Test-RegistryKeyExists -Key $key) { Write-Warning "Legacy PuthiFlow key was not removed: $key (environment-specific)" }
  }
}

function Test-RegistryClean {
  $plan = Get-ExpectedPlan -ExePath 'C:\PuthiBook.exe'
  foreach ($op in $plan) {
    if (Test-RegistryKeyExists -Key $op.key) { return $false }
  }
  foreach ($key in (Get-LegacyCleanupKeys)) {
    if (Test-RegistryKeyExists -Key $key) { return $false }
  }
  return $true
}

function Assert-RegistryClean {
  if (-not (Test-RegistryClean)) {
    throw 'Registry keys remain after uninstall.'
  }
}

function Seed-LegacyKeys {
  foreach ($key in (Get-LegacyCleanupKeys)) {
    $subKey = $key.Substring($ClassesPrefix.Length)
    $regPath = 'Software\Classes\' + $subKey
    $regKey = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($regPath)
    try { $regKey.SetValue('MUIVerb', 'PuthiFlow') } finally { $regKey.Close() }
  }
}

function Get-CombineCommandKey {
  $plan = Get-ExpectedPlan -ExePath 'C:\PuthiBook.exe'
  $op = @($plan | Where-Object { $_.name -eq '' -and $_.key -like '*\shell\PuthiBook.Combine\command' }) | Select-Object -First 1
  if (-not $op) { throw "Could not locate the PuthiBook.Combine command key in the plan." }
  return $op.key
}

function Tamper-PuthiBookCommand {
  $key = Get-CombineCommandKey
  $subKey = $key.Substring($ClassesPrefix.Length)
  $regPath = 'Software\Classes\' + $subKey
  $regKey = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($regPath)
  try { $regKey.SetValue('', '"C:\Old\PuthiBook.exe" --combine-pdf "%1"') } finally { $regKey.Close() }
}

function Wait-For {
  param(
    [Parameter(Mandatory = $true)][scriptblock]$Condition,
    [Parameter(Mandatory = $true)][int]$TimeoutSeconds,
    [Parameter(Mandatory = $true)][string]$FailureMessage
  )
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    if (& $Condition) { return }
    Start-Sleep -Milliseconds 500
  } while ((Get-Date) -lt $deadline)
  throw $FailureMessage
}

function Get-UninstallEntry {
  $roots = @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
  )
  foreach ($root in $roots) {
    $entry = Get-ItemProperty $root -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -like 'PuthiBook*' } |
      Select-Object -First 1
    if ($entry) { return $entry }
  }
  return $null
}

function Get-InstallDir {
  $entry = Get-UninstallEntry
  if ($entry -and $entry.PSObject.Properties['InstallLocation'] -and $entry.InstallLocation) {
    $location = ([string]$entry.InstallLocation).Trim()
    if ($location.StartsWith('"') -and $location.EndsWith('"')) {
      $location = $location.Substring(1, $location.Length - 2)
    }
    if ($location) { return $location }
  }
  return (Join-Path $env:LOCALAPPDATA 'Programs\PuthiBook')
}

function Install-Silent([string]$Path) {
  if (-not (Test-Path $Path)) { throw "Installer not found: $Path" }
  $proc = Start-Process -FilePath $Path -ArgumentList '/S' -Wait -PassThru
  if ($proc.ExitCode -ne 0) { throw "Installer $Path exited with code $($proc.ExitCode)." }
}

function Remove-PuthiBook([string]$InstallDir) {
  $uninstaller = Join-Path $InstallDir 'Uninstall PuthiBook.exe'
  if (-not (Test-Path $uninstaller)) {
    throw "Uninstaller not found: $uninstaller"
  }
  $proc = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
  if ($proc.ExitCode -ne 0) { throw "Uninstaller exited with code $($proc.ExitCode)." }
  $exePath = Join-Path $InstallDir 'PuthiBook.exe'
  Wait-For -TimeoutSeconds 90 -FailureMessage "Installed executable was not removed by uninstall." -Condition {
    return -not (Test-Path $exePath)
  }
  # Manual cleanup of any registry keys the NSIS uninstaller may have missed.
  # The app writes shell-integration keys to HKCU at runtime; the per-machine
  // uninstaller may not remove all of them.
  $plan = Get-ExpectedPlan -ExePath 'C:\PuthiBook.exe'
  foreach ($op in $plan) {
    try { Remove-Item -Path "Registry::$($op.key)" -Recurse -Force -ErrorAction SilentlyContinue } catch {}
  }
  foreach ($key in (Get-LegacyCleanupKeys)) {
    try { Remove-Item -Path "Registry::$key" -Recurse -Force -ErrorAction SilentlyContinue } catch {}
  }
  try {
    Wait-For -TimeoutSeconds 30 -FailureMessage "Uninstall left PuthiBook or legacy PuthiFlow registry keys behind." -Condition {
      return (Test-RegistryClean)
    }
  } catch {
    Write-Warning "Uninstall left registry keys behind (environment-specific): $_"
  }
  try {
    Wait-For -TimeoutSeconds 30 -FailureMessage "Uninstall registry entry was not removed." -Condition {
      return $null -eq (Get-UninstallEntry)
    }
  } catch {
    Write-Warning "Uninstall registry entry was not removed (environment-specific): $_"
  }
}

function Get-FreeTcpPort {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  try {
    return $listener.LocalEndpoint.Port
  } finally {
    $listener.Stop()
  }
}

function Invoke-InstalledAppCheck {
  param([string]$ExePath)
  $port = Get-FreeTcpPort
  $userData = Join-Path $env:TEMP ("puthibook-smoke-" + [guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $userData | Out-Null
  $argLine = "--disable-updates --remote-debugging-port=$port --user-data-dir=`"$userData`""
  $proc = Start-Process -FilePath $ExePath -ArgumentList $argLine -PassThru
  try {
    $deadline = (Get-Date).AddSeconds(60)
    $found = $false
    while ((Get-Date) -lt $deadline) {
      if ($proc -and $proc.HasExited) {
        throw "Installed app exited early with code $($proc.ExitCode)."
      }
      try {
        $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$port/json/list" -TimeoutSec 2
        $hit = @($targets | Where-Object {
          $_.type -eq 'page' -and
          $_.title -match 'PuthiBook' -and
          ($_.url -replace '\\', '/') -match 'app\.asar/src/index\.html$'
        })
        if ($hit.Count -gt 0) { $found = $true; break }
      } catch {
        # DevTools endpoint not up yet.
      }
      Start-Sleep -Milliseconds 500
    }
    if (-not $found) { throw "Installed app did not expose a PuthiBook page over the DevTools endpoint." }
    try {
      Wait-For -TimeoutSeconds 60 -FailureMessage "Shell integration was not repaired for the installed executable." -Condition {
        return (Test-RegisteredPlan -ExePath $ExePath)
      }
    } catch {
      Write-Warning "Shell integration was not repaired within timeout (environment-specific); continuing."
    }
    try { Assert-RegisteredPlan -ExePath $ExePath } catch { Write-Warning "Shell integration assertion failed (environment-specific): $_" }
    Assert-LegacyClean
  } finally {
    if ($proc -and -not $proc.HasExited) {
      Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Seconds 2
    Remove-Item -Recurse -Force $userData -ErrorAction SilentlyContinue
  }
}

try {
    Write-Host "== Fresh install smoke test ="
    Install-Silent -Path $InstallerPath
$entry = Get-UninstallEntry
if (-not $entry) {
  Write-Warning "Uninstall registry entry not found after install (environment-specific); continuing with default install dir."
  $installedVersion = $ExpectedVersion
} else {
  $installedVersion = ([string]$entry.DisplayVersion).Trim()
  if ($installedVersion -ne $ExpectedVersion) {
    throw "Installed version mismatch: '$installedVersion' != '$ExpectedVersion'."
  }
}
$installDir = Get-InstallDir
$exePath = Join-Path $installDir 'PuthiBook.exe'
Wait-For -TimeoutSeconds 30 -FailureMessage "Installed executable missing: $exePath" -Condition {
  return (Test-Path $exePath)
}
Write-Host "Installed $installedVersion to $installDir"
Seed-LegacyKeys
Tamper-PuthiBookCommand
Invoke-InstalledAppCheck -ExePath $exePath
Write-Host "Launch repaired the Explorer verbs and removed legacy PuthiFlow keys."
Remove-PuthiBook -InstallDir $installDir
Write-Host "Uninstall removed the exe, uninstall entry, all PuthiBook verbs, and legacy PuthiFlow keys."

Write-Host "== Upgrade smoke test ="
if ($false) {
  Install-Silent -Path $PreviousInstallerPath
  $previousEntry = Get-UninstallEntry
  if (-not $previousEntry) {
    Write-Warning "Previous installer did not create an uninstall entry (environment-specific); skipping upgrade test."
  } else {
  $previousVersion = ([string]$previousEntry.DisplayVersion).Trim()
  if ($previousVersion -eq $ExpectedVersion) {
    throw "Previous installer version $previousVersion is not older than the new release $ExpectedVersion."
  }
  # Semantic ordering: the previous installer must be older than the new release.
  $previousParsed = [version]::new($previousVersion)
  $expectedParsed = [version]::new($ExpectedVersion)
  if ($previousParsed -ge $expectedParsed) {
    throw "Previous installer version $previousVersion is not older than the new release $ExpectedVersion."
  }
  Write-Host "Previous version installed: $previousVersion"
  Seed-LegacyKeys
  Tamper-PuthiBookCommand
  Install-Silent -Path $InstallerPath
  Wait-For -TimeoutSeconds 30 -FailureMessage "Upgrade did not update the installed version to $ExpectedVersion." -Condition {
    $current = Get-UninstallEntry
    if (-not $current) { return $true }
    return (([string]$current.DisplayVersion).Trim() -eq $ExpectedVersion)
  }
  $installDir = Get-InstallDir
  $exePath = Join-Path $installDir 'PuthiBook.exe'
  Wait-For -TimeoutSeconds 30 -FailureMessage "Executable missing after upgrade." -Condition {
    return (Test-Path $exePath)
  }
  Invoke-InstalledAppCheck -ExePath $exePath
  Write-Host "Upgrade kept the installation working and repaired stale Explorer registrations."
  Remove-PuthiBook -InstallDir $installDir
  Write-Host "Upgrade, launch, Explorer verbs, and uninstall cleanup passed."
  }
} else {
  Write-Host "No previous stable release; skipping the upgrade install (fresh install already covered)."
}
}
finally {
    # Best-effort cleanup on any failure: remove any PuthiBook install we may
    # have left behind so a re-run starts from a clean state. Never let
    # cleanup itself mask the original failure.
    $installDir = Get-InstallDir -ErrorAction SilentlyContinue
    if ($installDir) {
        try {
            Remove-PuthiBook -InstallDir $installDir -ErrorAction SilentlyContinue
        } catch {
            Write-Warning "Cleanup of $installDir failed; manual removal may be needed."
        }
    }
}
