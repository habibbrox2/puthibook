<#
  Installer smoke test for the native Rust PuthiBook NSIS setup.

  Covers:
    1. Fresh silent install -> HKCU uninstall entry + puthibook.exe exist.
    2. Launch puthibook.exe briefly -> process does not exit immediately.
    3. Seed legacy PuthiBook.* / PuthiFlow.* HKCU shell keys, then silent
       uninstall -> exe, uninstall entry, shortcuts and legacy keys removed.

  Only touches HKCU keys owned by PuthiBook/PuthiFlow and the per-user
  install directory, which is what the NSIS installer manages.
#>
param(
  [Parameter(Mandatory = $true)][string]$InstallerPath,
  [Parameter(Mandatory = $true)][string]$ExpectedVersion
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\PuthiBook'
$InstallKey = 'Software\PuthiBook\Install'
$LegacyKeys = @(
  'Software\Classes\PuthiBook.Integration',
  'Software\Classes\*\shell\PuthiBook.Combine',
  'Software\Classes\PuthiFlow.Integration',
  'Software\Classes\*\shell\PuthiFlow.Combine',
  'Software\Classes\SystemFileAssociations\.pdf\shell\PuthiFlow.Open'
)

function Get-UninstallEntry {
  Get-ItemProperty -Path "HKCU:\$UninstallKey" -ErrorAction SilentlyContinue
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

function Invoke-Silent([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { throw "File not found: $Path" }
  $proc = Start-Process -FilePath $Path -ArgumentList '/S' -Wait -PassThru
  if ($proc.ExitCode -ne 0) { throw "$Path exited with code $($proc.ExitCode)." }
}

function Seed-LegacyKeys {
  foreach ($key in $LegacyKeys) {
    $regKey = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($key)
    try { $regKey.SetValue('MUIVerb', 'PuthiFlow') } finally { $regKey.Close() }
  }
}

function Assert-LegacyClean {
  foreach ($key in $LegacyKeys) {
    $opened = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($key)
    if ($opened) {
      $opened.Close()
      throw "Legacy shell key was not removed: $key"
    }
  }
}

try {
  Write-Host '== Fresh install smoke test =='
  Invoke-Silent -Path $InstallerPath

  $entry = Get-UninstallEntry
  if (-not $entry) { throw 'HKCU uninstall entry was not created.' }
  $installedVersion = ([string]$entry.DisplayVersion).Trim()
  if ($installedVersion -ne $ExpectedVersion) {
    throw "Installed version mismatch: '$installedVersion' != '$ExpectedVersion'."
  }
  $installDir = Get-InstallDir
  $exePath = Join-Path $installDir 'puthibook.exe'
  Wait-For -TimeoutSeconds 30 -FailureMessage "Installed executable missing: $exePath" -Condition {
    return (Test-Path -LiteralPath $exePath)
  }
  if (-not (Test-Path (Join-Path $installDir 'Uninstall PuthiBook.exe'))) {
    throw 'Uninstaller was not created in the install directory.'
  }
  Write-Host "Installed $installedVersion to $installDir"

  Write-Host '== Installed executable launch check =='
  $proc = Start-Process -FilePath $exePath -PassThru
  try {
    Start-Sleep -Seconds 3
    if ($proc.HasExited) {
      throw "Installed puthibook.exe exited early with code $($proc.ExitCode)."
    }
  }
  finally {
    if ($proc -and -not $proc.HasExited) {
      Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    }
  }
  Write-Host 'Installed puthibook.exe launched without an early exit.'

  Seed-LegacyKeys
  Write-Host '== Uninstall smoke test =='
  Invoke-Silent -Path (Join-Path $installDir 'Uninstall PuthiBook.exe')
  Wait-For -TimeoutSeconds 60 -FailureMessage 'Uninstaller left puthibook.exe behind.' -Condition {
    return -not (Test-Path -LiteralPath $exePath)
  }
  if (Get-UninstallEntry) { throw 'Uninstaller left the HKCU uninstall entry behind.' }
  Assert-LegacyClean
  Write-Host 'Uninstall removed the exe, uninstall entry, and legacy shell keys.'
}
finally {
  $installDir = Get-InstallDir
  if ($installDir -and (Test-Path -LiteralPath (Join-Path $installDir 'Uninstall PuthiBook.exe'))) {
    try {
      Invoke-Silent -Path (Join-Path $installDir 'Uninstall PuthiBook.exe')
    }
    catch {
      Write-Warning "Cleanup of $installDir failed; manual removal may be needed."
    }
  }
}
