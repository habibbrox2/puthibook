<#
.SYNOPSIS
  Authenticode-sign files with signtool, using whichever signing material is configured.

.DESCRIPTION
  Tries, in order:
    1. A code-signing certificate file:   WINDOWS_CERTIFICATE (base64 .pfx), WINDOWS_CERTIFICATE_PASSWORD
    2. Azure Trusted Signing:             AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET,
                                          AZURE_SIGNING_ENDPOINT (e.g. https://eus.codesigning.azure.net),
                                          AZURE_SIGNING_ACCOUNT, AZURE_CERT_PROFILE
                                          TRUSTED_SIGNING_CLIENT_VERSION, TRUSTED_SIGNING_CLIENT_SHA256
  With neither, it prints a warning and leaves the files unsigned (exit code 0), so test builds
  still produce installers. Nightly callers require signing with -Required and can check signing
  configuration with -Required -CheckOnly. Compilation uses the separate -CheckBuildEnvironment
  mode, without importing signing keys.

  With -AllowUntrustedRoot, a self-signed certificate is accepted (signature
  integrity via Get-AuthenticodeSignature, without chain-trust verification),
  which is needed when the configured certificate is self-signed.

  This is the one place to adapt when the signing setup changes (an HSM/cloud key, a different
  timestamp server, ...). Optional overrides: WINDOWS_TIMESTAMP_URL, SIGNTOOL (path to signtool.exe).
  For Azure Trusted Signing, the Microsoft.Trusted.Signing.Client package download is pinned by
  version+SHA256 and verified before use. Timestamp defaults use SHA-256 RFC3161 HTTP
  endpoints: this Windows SDK's signtool rejects HTTPS URLs with "Invalid Timestamp URL".
  Override with WINDOWS_TIMESTAMP_URL when a supported HTTPS endpoint is available.

.EXAMPLE
  pwsh packaging/windows/sign.ps1 dist/puthibook.exe dist/PuthiBook.msi
#>
param(
  [Parameter(Position = 0, ValueFromRemainingArguments = $true)]
  [string[]] $Files,
  [switch] $Required,
  [switch] $CheckOnly,
  [switch] $CheckBuildEnvironment,
  [switch] $AllowUntrustedRoot
)
$ErrorActionPreference = 'Stop'

function Write-Warn([string] $Message) {
  if ($env:GITHUB_ACTIONS) { Write-Output "::warning::$Message" } else { Write-Warning $Message }
}

function Assert-AuthenticodeSignature($Signature, [switch] $AllowUntrustedRoot) {
  if (-not $Signature -or -not $Signature.SignerCertificate) {
    throw 'Required signing must produce an Authenticode signature and signer certificate'
  }
  $trusted = $Signature.Status -ceq 'Valid'
  $selfSigned = $AllowUntrustedRoot -and $Signature.Status -ceq 'UnknownError'
  if (-not $trusted -and -not $selfSigned) {
    throw "Required signing failed signature verification (status: $($Signature.Status))"
  }
}

function Find-SignTool {
  if ($env:SIGNTOOL) { return $env:SIGNTOOL }
  $onPath = Get-Command signtool.exe -ErrorAction SilentlyContinue
  if ($onPath) { return $onPath.Source }
  $kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
  $found = Get-ChildItem -Path $kits -Recurse -Filter signtool.exe -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match '\\x64\\signtool\.exe$' } |
    Sort-Object FullName -Descending | Select-Object -First 1
  if (-not $found) { throw 'signtool.exe not found (install the Windows SDK)' }
  return $found.FullName
}

function Invoke-SignTool([string[]] $Arguments) {
  & $script:SignTool @Arguments
  if ($LASTEXITCODE -ne 0) { throw "signtool $($Arguments[0]) failed with exit code $LASTEXITCODE" }
}

$azureVars = 'AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_SIGNING_ENDPOINT', 'AZURE_SIGNING_ACCOUNT', 'AZURE_CERT_PROFILE'
if ($CheckBuildEnvironment) {
  # Signing material must never reach compilation. Prints nothing when the environment is clean.
  if ($Required -or $CheckOnly -or $Files) { throw '-CheckBuildEnvironment is separate from signing' }
  $names = @('WINDOWS_CERTIFICATE', 'WINDOWS_CERTIFICATE_PASSWORD') + $azureVars
  if ($names | Where-Object { [Environment]::GetEnvironmentVariable($_) }) {
    throw 'Compilation must not receive signing credentials; use a separate trusted signing step'
  }
  return
}
$haveCert = [bool]$env:WINDOWS_CERTIFICATE
$haveAzure = -not ($azureVars | Where-Object { -not [Environment]::GetEnvironmentVariable($_) })

if ($Required -and -not $haveCert -and -not $haveAzure) {
  throw 'Nightly signing is required: configure WINDOWS_CERTIFICATE or the complete existing Azure signing configuration'
}
if ($CheckOnly) {
  if ($Files) { throw '-CheckOnly does not sign files' }
  return
}
if (-not $Files) { throw 'At least one file is required for signing' }
$Files = $Files | ForEach-Object { (Resolve-Path $_).Path }

if (-not $haveCert -and -not $haveAzure) {
  Write-Warn "Windows signing secrets not set (WINDOWS_CERTIFICATE or AZURE_*): leaving unsigned: $($Files -join ', ')"
  exit 0
}

$script:SignTool = Find-SignTool
$common = @('sign', '/v', '/fd', 'SHA256', '/td', 'SHA256', '/d', 'PuthiBook', '/du', 'https://github.com/habibbrox2/puthibook')
$tmp = Join-Path ([IO.Path]::GetTempPath()) "puthibook-sign-$PID"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

try {
  if ($haveCert) {
    Write-Output "Signing with WINDOWS_CERTIFICATE: $($Files -join ', ')"
    $pfx = Join-Path $tmp 'cert.pfx'
    [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINDOWS_CERTIFICATE))
    $ts = if ($env:WINDOWS_TIMESTAMP_URL) { $env:WINDOWS_TIMESTAMP_URL } else { 'http://timestamp.digicert.com' }
    $signArgs = $common + @('/tr', $ts, '/f', $pfx)
    if ($env:WINDOWS_CERTIFICATE_PASSWORD) { $signArgs += @('/p', $env:WINDOWS_CERTIFICATE_PASSWORD) }
    Invoke-SignTool ($signArgs + $Files)
  }
  else {
    Write-Output "Signing with Azure Trusted Signing ($env:AZURE_SIGNING_ACCOUNT / $env:AZURE_CERT_PROFILE): $($Files -join ', ')"
    # The dlib authenticates with DefaultAzureCredential, which reads AZURE_TENANT_ID,
    # AZURE_CLIENT_ID and AZURE_CLIENT_SECRET from the environment.
    $pkg = Join-Path $tmp 'trusted-signing.zip'
    $clientVersion = $env:TRUSTED_SIGNING_CLIENT_VERSION
    $clientSha256 = $env:TRUSTED_SIGNING_CLIENT_SHA256
    if (-not $clientVersion -or -not $clientSha256) {
      throw 'Azure Trusted Signing requires TRUSTED_SIGNING_CLIENT_VERSION and TRUSTED_SIGNING_CLIENT_SHA256 for a verified Microsoft.Trusted.Signing.Client download'
    }
    $pkgUri = "https://www.nuget.org/api/v2/package/Microsoft.Trusted.Signing.Client/$clientVersion"
    Invoke-WebRequest -Uri $pkgUri -OutFile $pkg
    $actualSha256 = (Get-FileHash -LiteralPath $pkg -Algorithm SHA256).Hash.ToLowerInvariant()
    $expectedSha256 = $clientSha256.Trim().ToLowerInvariant()
    if ($actualSha256 -ne $expectedSha256) {
      throw "Microsoft.Trusted.Signing.Client SHA256 mismatch (expected $expectedSha256, got $actualSha256)"
    }
    Expand-Archive -Path $pkg -DestinationPath (Join-Path $tmp 'client') -Force
    $dlib = Get-ChildItem -Path (Join-Path $tmp 'client') -Recurse -Filter Azure.CodeSigning.Dlib.dll |
      Where-Object { $_.FullName -match '\\x64\\' } | Select-Object -First 1
    if (-not $dlib) { throw 'Azure.CodeSigning.Dlib.dll not found in Microsoft.Trusted.Signing.Client' }
    $metadata = Join-Path $tmp 'metadata.json'
    @{
      Endpoint               = $env:AZURE_SIGNING_ENDPOINT
      CodeSigningAccountName = $env:AZURE_SIGNING_ACCOUNT
      CertificateProfileName = $env:AZURE_CERT_PROFILE
    } | ConvertTo-Json | Set-Content -Path $metadata -Encoding utf8
    $ts = if ($env:WINDOWS_TIMESTAMP_URL) { $env:WINDOWS_TIMESTAMP_URL } else { 'http://timestamp.acs.microsoft.com' }
    Invoke-SignTool ($common + @('/tr', $ts, '/dlib', $dlib.FullName, '/dmdf', $metadata) + $Files)
  }
  if ($AllowUntrustedRoot) {
    foreach ($file in $Files) {
      $signature = Get-AuthenticodeSignature -LiteralPath $file
      if (-not $signature.SignerCertificate -or ($signature.Status -cne 'Valid' -and $signature.Status -cne 'UnknownError')) {
        throw "Signature verification failed for $file (status: $($signature.Status))"
      }
      if ($signature.Status -ceq 'UnknownError') {
        Write-Warn "Signature applied to $file, but its certificate chain is not trusted on this machine (self-signed certificate)."
      }
    }
  }
  else {
    Invoke-SignTool (@('verify', '/pa', '/v') + $Files)
  }
  if ($Required) {
    foreach ($file in $Files) { Assert-AuthenticodeSignature (Get-AuthenticodeSignature -LiteralPath $file) -AllowUntrustedRoot:$AllowUntrustedRoot }
  }
}
finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
