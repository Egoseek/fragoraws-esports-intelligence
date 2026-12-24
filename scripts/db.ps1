<#
.SYNOPSIS
  Manage the local PostgreSQL cluster used for development.

.DESCRIPTION
  Uses portable PostgreSQL binaries (no admin rights, no Windows service).
  The cluster lives in .local\pgdata, which is git-ignored because it holds
  data derived from the licensed GRID dataset.

  Set PG_BIN to the folder containing pg_ctl.exe if it is not in the default
  location (%LOCALAPPDATA%\Programs\postgresql-18.7\pgsql\bin) or on PATH.

.EXAMPLE
  ./scripts/db.ps1 init     # create cluster, role and database, write .env
  ./scripts/db.ps1 start
  ./scripts/db.ps1 status
  ./scripts/db.ps1 stop
#>
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidateSet('init', 'start', 'stop', 'status', 'psql')]
    [string]$Command,
    [int]$Port = 5432
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $root '.local\pgdata'
$logFile = Join-Path $root '.local\postgres.log'
$envFile = Join-Path $root '.env'
$dbName = 'c9intel'
$dbUser = 'c9intel'

function Find-PgBin {
    if ($env:PG_BIN -and (Test-Path (Join-Path $env:PG_BIN 'pg_ctl.exe'))) { return $env:PG_BIN }
    $default = Join-Path $env:LOCALAPPDATA 'Programs\postgresql-18.7\pgsql\bin'
    if (Test-Path (Join-Path $default 'pg_ctl.exe')) { return $default }
    $cmd = Get-Command pg_ctl.exe -ErrorAction SilentlyContinue
    if ($cmd) { return (Split-Path -Parent $cmd.Source) }
    throw "pg_ctl.exe not found. Install PostgreSQL 16+ or set PG_BIN."
}

$bin = Find-PgBin
$pgCtl = Join-Path $bin 'pg_ctl.exe'

function Start-Cluster {
    # Start detached: if pg_ctl's output were piped, postgres.exe would inherit the
    # pipe handle and the calling shell would hang until the server stops.
    $argList = @('-D', "`"$dataDir`"", '-l', "`"$logFile`"", '-w', '-t', '60', 'start')
    # Not -Wait: in Windows PowerShell 5.1 that also waits for postgres.exe (a descendant).
    $p = Start-Process -FilePath $pgCtl -ArgumentList $argList -WindowStyle Hidden -PassThru
    $p.WaitForExit()
    if ($p.ExitCode -ne 0) { throw "pg_ctl start failed (exit $($p.ExitCode)); see $logFile" }
    Write-Host "PostgreSQL started (log: $logFile)"
}

function Get-EnvValue([string]$key) {
    if (-not (Test-Path $envFile)) { return $null }
    $line = Get-Content $envFile | Where-Object { $_ -match "^$key=" } | Select-Object -First 1
    if ($line) { return $line.Substring($key.Length + 1) }
    return $null
}

switch ($Command) {
    'init' {
        if (Test-Path (Join-Path $dataDir 'PG_VERSION')) { Write-Host "Cluster already exists at $dataDir"; break }
        New-Item -ItemType Directory -Force (Split-Path $dataDir) | Out-Null

        # Random superuser + app passwords; only ever stored in the git-ignored .env
        $chars = [char[]]'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
        $superPw = -join (1..24 | ForEach-Object { $chars | Get-Random })
        $appPw = -join (1..24 | ForEach-Object { $chars | Get-Random })
        $pwFile = Join-Path $root '.local\superpw.tmp'
        Set-Content -Path $pwFile -Value $superPw -NoNewline -Encoding ascii
        try {
            & (Join-Path $bin 'initdb.exe') -D $dataDir -U postgres --pwfile=$pwFile -A scram-sha-256 -E UTF8 --locale=C | Out-Host
        } finally { Remove-Item $pwFile -Force }
        if ($LASTEXITCODE -ne 0) { throw "initdb failed" }

        # Listen on localhost only
        Add-Content -Path (Join-Path $dataDir 'postgresql.conf') -Value @"

# --- c9intel dev settings ---
listen_addresses = 'localhost'
port = $Port
timezone = 'UTC'
shared_buffers = 512MB
work_mem = 32MB
maintenance_work_mem = 512MB
max_wal_size = 4GB
"@
        Start-Cluster
        $env:PGPASSWORD = $superPw
        $psql = Join-Path $bin 'psql.exe'
        & $psql -h localhost -p $Port -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE ROLE $dbUser LOGIN PASSWORD '$appPw';" | Out-Host
        & $psql -h localhost -p $Port -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $dbName OWNER $dbUser;" | Out-Host
        Remove-Item Env:\PGPASSWORD

        $envLines = @(
            "# Local secrets - never commit (git-ignored)",
            "DATABASE_URL=postgresql+psycopg://${dbUser}:${appPw}@localhost:$Port/$dbName",
            "PG_SUPERUSER_PASSWORD=$superPw"
        )
        if (Test-Path $envFile) {
            $existing = Get-Content $envFile | Where-Object { $_ -notmatch '^(DATABASE_URL|PG_SUPERUSER_PASSWORD)=' -and $_ -notmatch '^# Local secrets' }
            $envLines = $envLines + $existing
        }
        Set-Content -Path $envFile -Value $envLines -Encoding utf8
        Write-Host "Cluster initialised. Connection string written to .env"
    }
    'start' { Start-Cluster }
    'stop' { & $pgCtl -D $dataDir -w stop -m fast }
    'status' { & $pgCtl -D $dataDir status }
    'psql' {
        $url = Get-EnvValue 'DATABASE_URL'
        if (-not $url) { throw "DATABASE_URL missing from .env; run init first" }
        & (Join-Path $bin 'psql.exe') ($url -replace '\+psycopg', '')
    }
}
