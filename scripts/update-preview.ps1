# Publish frontend files to the explicitly configured, isolated local Halo preview.
$ErrorActionPreference='Stop'
$workspace=(Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$destination=Join-Path $workspace '.runtime/sleepisle/live-web'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
Copy-Item -Path (Join-Path $PSScriptRoot '../web/*') -Destination $destination -Recurse -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../LICENSE') -Destination (Join-Path $destination 'LICENSE') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../NOTICE.md') -Destination (Join-Path $destination 'NOTICE.txt') -Force
'Local frontend snapshot updated.'
