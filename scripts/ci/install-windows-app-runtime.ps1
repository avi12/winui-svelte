# Installs the Windows App Runtime the pinned Windows App SDK needs (framework,
# main, singleton and DDLM packages), so that a process on a runner that has
# none can bootstrap it. winapp.yaml names the version: the one source.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$yaml = Get-Content (Join-Path $PSScriptRoot '..\..\winapp.yaml') -Raw
$match = [regex]::Match($yaml, 'Microsoft\.WindowsAppSDK\s+version:\s*((\d+\.\d+)\.\d+)')
if (-not $match.Success) {
  throw 'winapp.yaml names no Microsoft.WindowsAppSDK version'
}

$version = $match.Groups[1].Value
$minor = $match.Groups[2].Value
$folder = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$installer = Join-Path $folder 'windowsappruntimeinstall-x64.exe'
Invoke-WebRequest -Uri "https://aka.ms/windowsappsdk/$minor/$version/windowsappruntimeinstall-x64.exe" -OutFile $installer
$process = Start-Process -FilePath $installer -ArgumentList '--quiet' -Wait -PassThru
if ($process.ExitCode -ne 0) {
  throw "The Windows App Runtime installer exited with $($process.ExitCode)"
}

Get-AppxPackage -Name 'Microsoft.WindowsAppRuntime.*' | Select-Object -ExpandProperty PackageFullName
