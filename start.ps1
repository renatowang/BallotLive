param(
    [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$OutDir = Join-Path $Root "server\out"
$SourceFile = Join-Path $Root "server\VotingServer.java"

if (-not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir | Out-Null
}

Write-Host "Compiling VotingServer.java..." -ForegroundColor Cyan
javac -encoding UTF-8 -d $OutDir $SourceFile

Write-Host "Starting BallotLive on http://localhost:$Port ..." -ForegroundColor Green
Set-Location $Root
java -cp $OutDir VotingServer $Port
