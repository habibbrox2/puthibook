# Installs the pinned OSV-Scanner release into tools/bin (not a global install).
# Usage: powershell -ExecutionPolicy Bypass -File scripts/install-osv-scanner.ps1
$ErrorActionPreference = 'Stop'

$version = 'v2.8.0'
$asset = 'osv-scanner_windows_amd64.exe'
$destDir = Join-Path $PSScriptRoot '..\tools\bin'
$dest = Join-Path $destDir 'osv-scanner.exe'

if (Test-Path $dest) {
    Write-Output "OSV-Scanner already installed: $dest"
    exit 0
}

New-Item -ItemType Directory -Path $destDir -Force | Out-Null
$url = "https://github.com/google/osv-scanner/releases/download/$version/$asset"
Write-Output "Downloading $url"
Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing

if (-not (Test-Path $dest) -or (Get-Item $dest).Length -le 0) {
    throw 'OSV-Scanner download failed.'
}

$checksumsUrl = "https://github.com/google/osv-scanner/releases/download/$version/osv-scanner_SHA256SUMS"
try {
    $response = Invoke-WebRequest -Uri $checksumsUrl -UseBasicParsing
    $checksums = if ($response.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($response.Content) } else { $response.Content }
    $line = ($checksums -split "`n" | Where-Object { $_ -match [regex]::Escape($asset) } | Select-Object -First 1)
    $expected = if ($line) { ($line -split '\s+')[0].Trim() } else { '' }
    if ($expected) {
        $actual = (Get-FileHash $dest -Algorithm SHA256).Hash.ToLower()
        if ($actual -ne $expected.ToLower()) { throw "OSV-Scanner checksum mismatch: $actual != $expected" }
        Write-Output 'Checksum verified.'
    } else {
        Write-Warning "No checksum entry for $asset."
    }
} catch {
    Write-Warning "Checksum verification unavailable: $($_.Exception.Message)"
}

& $dest --version
Write-Output "Installed $dest"
