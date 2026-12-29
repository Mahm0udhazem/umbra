<#
  UMBRA updater.
  Checks Google's official Chromium snapshot storage for a newer Windows x64 build,
  verifies the download against the md5 Google publishes in the response headers,
  swaps the program files in place and leaves the profile alone.

  Run it from the install folder:  powershell -ExecutionPolicy Bypass -File .\Update-Umbra.ps1
#>

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$base = 'https://storage.googleapis.com/chromium-browser-snapshots/Win_x64'
$versionFile = Join-Path $root 'version.txt'

function Get-Installed {
  if (Test-Path $versionFile) {
    $raw = Get-Content $versionFile -Raw
    if ($raw -match 'rev=(\d+)') { return $Matches[1] }
  }
  return '0'
}

Write-Host 'UMBRA updater'
$installed = Get-Installed
$latest = (Invoke-WebRequest -UseBasicParsing "$base/LAST_CHANGE").Content.Trim()
Write-Host "installed revision: $installed"
Write-Host "latest revision:    $latest"

if ([int64]$latest -le [int64]$installed) {
  Write-Host 'Already current. Nothing to do.'
  exit 0
}

$url = "$base/$latest/chrome-win.zip"
Write-Host "downloading $url"
$tmp = Join-Path $env:TEMP ("umbra-" + $latest + ".zip")
$client = New-Object System.Net.Http.HttpClient
$response = $client.GetAsync($url, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).Result
$response.EnsureSuccessStatusCode()

# Google publishes md5 and crc32c in x-goog-hash; that is the only checksum the
# snapshot bucket offers, so it is the one we verify against.
$published = ($response.Headers.GetValues('x-goog-hash') | Where-Object { $_ -like 'md5=*' }) -replace '^md5=', ''
$total = $response.Content.Headers.ContentLength
$in = $response.Content.ReadAsStreamAsync().Result
$out = [System.IO.File]::Create($tmp)
$buf = New-Object byte[] 1048576
$done = 0
$sw = [System.Diagnostics.Stopwatch]::StartNew()
while (($read = $in.Read($buf, 0, $buf.Length)) -gt 0) {
  $out.Write($buf, 0, $read)
  $done += $read
  $pct = if ($total) { [math]::Round(100 * $done / $total) } else { 0 }
  Write-Progress -Activity 'Downloading Chromium' -Status "$pct%  $([math]::Round($done/1MB)) of $([math]::Round($total/1MB)) MB" -PercentComplete $pct
}
$out.Close(); $in.Close(); $client.Dispose()
Write-Progress -Activity 'Downloading Chromium' -Completed

$md5 = [System.Security.Cryptography.MD5]::Create()
$hash = $md5.ComputeHash([System.IO.File]::ReadAllBytes($tmp))
$actual = [Convert]::ToBase64String($hash)
if ($actual -ne $published) {
  Remove-Item $tmp -Force
  throw "checksum mismatch: Google published $published, file is $actual. Nothing was replaced."
}
Write-Host "checksum ok ($published)"

Write-Host 'closing UMBRA if it is running'
Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$root*" } | Stop-Process -Force
Start-Sleep -Seconds 2

$stage = Join-Path $env:TEMP ("umbra-stage-" + $latest)
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
Expand-Archive -Path $tmp -DestinationPath $stage -Force
$new = Join-Path $stage 'chrome-win'

# Keep our launcher, our extension and our preferences; replace Chromium's files.
foreach ($item in Get-ChildItem $new) {
  $target = Join-Path $root $item.Name
  if (Test-Path $target) { Remove-Item $target -Recurse -Force }
  Move-Item $item.FullName $target
}

$ver = (Get-Item (Join-Path $root 'chrome.exe')).VersionInfo.ProductVersion
@"
rev=$latest
chromium=$ver
updated=$(Get-Date -Format o)
"@ | Set-Content $versionFile -Encoding UTF8

Remove-Item $tmp -Force
Remove-Item $stage -Recurse -Force
Write-Host "updated to revision $latest ($ver). Your profile was not touched."
