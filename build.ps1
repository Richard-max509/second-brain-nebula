param(
    [switch]$Run,
    [switch]$Extract
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$gcc = Get-Command gcc -ErrorAction SilentlyContinue
if (-not $gcc) {
    Write-Error "gcc not found. Install MSYS2 / MinGW-w64, or build with CMake."
}
$gcc = $gcc.Source

New-Item -ItemType Directory -Force build | Out-Null

$sources = Get-ChildItem -Path src -Filter *.c | ForEach-Object { $_.FullName }
$compileArgs = @('-std=c17', '-O2', '-Wall', '-Wextra', '-Isrc') + $sources + @('-o', 'build\nebula.exe', '-lm')

& $gcc @compileArgs
if ($LASTEXITCODE -ne 0) {
    Write-Error "Build failed (exit $LASTEXITCODE)"
}

Write-Host "Build OK: build\nebula.exe" -ForegroundColor Green

if ($Extract -or ($Run -and -not (Test-Path demo.notes.txt))) {
    $py = Get-Command python -ErrorAction SilentlyContinue
    if (-not $py) {
        Write-Error "Python not found. demo.notes.txt is required; run the extractor on a machine with Python."
    }
    & python tools/extract_notes.py demo-vault -o demo.notes.txt
    if ($LASTEXITCODE -ne 0) { Write-Error "extract_notes.py failed" }
}

if ($Run) {
    & .\build\nebula.exe build demo.notes.txt -o dist\nebula.html
    if ($LASTEXITCODE -ne 0) { Write-Error "nebula build failed" }
    Start-Process dist\nebula.html
}
