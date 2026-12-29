$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   PEMULIHAN DATABASE MINERSAFE (MariaDB Terisolasi)      " -ForegroundColor Cyan
Write-Host "   Credit: Adly Absyari | AernestLab Dev                  " -ForegroundColor DarkGray
Write-Host "   IG: @adlyabsyari_ | https://profile.aernest.id/adlyabsyari" -ForegroundColor DarkGray
Write-Host "==========================================================" -ForegroundColor Cyan

$projectRoot = Split-Path -Parent $PSScriptRoot
$dbRoot      = Join-Path $projectRoot "database"
$myIni       = Join-Path $dbRoot "my-minersafe.ini"
$dataDir     = Join-Path $dbRoot "data"
$tmpDir      = Join-Path $dbRoot "tmp"
$sqlDump     = Join-Path $dbRoot "minersafe.sql"

# Deteksi otomatis lokasi XAMPP
$xamppCandidates = @("D:\Database\xampp", "C:\xampp", "D:\xampp")
$xamppDir = $xamppCandidates | Where-Object { Test-Path (Join-Path $_ "mysql\bin\mysqld.exe") } | Select-Object -First 1
if (-not $xamppDir) {
    Write-Host "[ERROR] Instalasi XAMPP/MariaDB tidak ditemukan di D:\Database\xampp, C:\xampp, atau D:\xampp." -ForegroundColor Red
    exit 1
}

$mysqlBin    = Join-Path $xamppDir "mysql\bin"
$mysqldExe   = Join-Path $mysqlBin "mysqld.exe"
$mysqlExe    = Join-Path $mysqlBin "mysql.exe"
$adminExe    = Join-Path $mysqlBin "mysqladmin.exe"
$xamppBackup = Join-Path $xamppDir "mysql\backup"

Write-Host "[INFO] Project Root : $projectRoot" -ForegroundColor Gray
Write-Host "[INFO] XAMPP Dir    : $xamppDir" -ForegroundColor Gray
Write-Host "[INFO] Data Dir     : $dataDir" -ForegroundColor Gray
Write-Host "[INFO] SQL Dump     : $sqlDump" -ForegroundColor Gray

if (-not (Test-Path -LiteralPath $sqlDump)) {
    Write-Host "[ERROR] File dump minersafe.sql tidak ditemukan di $sqlDump" -ForegroundColor Red
    exit 1
}

# Selalu sinkronkan path database\my-minersafe.ini ke lokasi project & XAMPP aktual
$unixXampp = ($xamppDir -replace '\\', '/')
$unixData  = ($dataDir -replace '\\', '/')
$unixTmp   = ($tmpDir -replace '\\', '/')

$iniContent = @"
# Konfigurasi MariaDB Khusus MinerSafe-System (Ver 1.3)
# Dihasilkan otomatis oleh scripts/restore-database.ps1

[client]
port=3306
default-character-set=utf8mb4

[mysqld]
port=3306
basedir="$unixXampp/mysql"
plugin_dir="$unixXampp/mysql/lib/plugin/"
tmpdir="$unixTmp"
datadir="$unixData"
pid_file="mysql.pid"
log_error="mysql_error.log"

key_buffer_size=16M
max_allowed_packet=16M
sort_buffer_size=1M
net_buffer_length=8K
read_buffer_size=256K
read_rnd_buffer_size=512K
myisam_sort_buffer_size=8M
server-id=1

innodb_data_home_dir="$unixData"
innodb_data_file_path=ibdata1:10M:autoextend
innodb_log_group_home_dir="$unixData"
innodb_buffer_pool_size=32M
innodb_log_file_size=5M
innodb_log_buffer_size=8M
innodb_flush_log_at_trx_commit=1
innodb_lock_wait_timeout=50

sql_mode=NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION
log_bin_trust_function_creators=1
character-set-server=utf8mb4
collation-server=utf8mb4_general_ci

[mysqldump]
max_allowed_packet=16M
"@
[System.IO.File]::WriteAllText($myIni, $iniContent, (New-Object System.Text.UTF8Encoding($false)))

$alreadyRunning = [bool](Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue)
$startedHere = $false

if (-not $alreadyRunning) {
    if (-not (Test-Path -LiteralPath (Join-Path $dataDir "mysql"))) {
        Write-Host "`n[0/4] Menginisialisasi database\data bersih dari template XAMPP..." -ForegroundColor Yellow
        if (-not (Test-Path -LiteralPath $xamppBackup)) {
            Write-Host "[ERROR] Template backup XAMPP tidak ditemukan di $xamppBackup" -ForegroundColor Red
            exit 1
        }
        if (Test-Path -LiteralPath $dataDir) { Remove-Item -LiteralPath $dataDir -Recurse -Force }
        Copy-Item -LiteralPath $xamppBackup -Destination $dataDir -Recurse -Force
    }
    if (-not (Test-Path -LiteralPath $tmpDir)) {
        New-Item -Path $tmpDir -ItemType Directory -Force | Out-Null
    }

    Write-Host "`n[1/4] Menjalankan MariaDB standalone..." -ForegroundColor Yellow
    Start-Process -FilePath $mysqldExe `
        -ArgumentList "--defaults-file=`"$myIni`"", "--standalone" `
        -WindowStyle Minimized | Out-Null
    $startedHere = $true

    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue) {
            $ready = $true
            break
        }
    }
    if (-not $ready) {
        Write-Host "[ERROR] mysqld gagal listen di port 3306. Cek $dataDir\mysql_error.log" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "`n[1/4] MariaDB/MySQL sudah berjalan di port 3306." -ForegroundColor Green
}

Write-Host "`n[2/4] Membuat ulang database minersafe (bersih)..." -ForegroundColor Yellow
& $mysqlExe -h 127.0.0.1 -P 3306 -u root -e "DROP DATABASE IF EXISTS minersafe; CREATE DATABASE minersafe CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;"

Write-Host "`n[3/4] Mengimpor skema & data dari database\minersafe.sql..." -ForegroundColor Cyan
$sqlText = [System.IO.File]::ReadAllText($sqlDump, [System.Text.Encoding]::UTF8)
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $mysqlExe
$psi.Arguments = "-h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4 minersafe"
$psi.RedirectStandardInput = $true
$psi.RedirectStandardError = $true
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$p = [System.Diagnostics.Process]::Start($psi)
$p.StandardInput.Write($sqlText)
$p.StandardInput.Close()
$errOut = $p.StandardError.ReadToEnd()
$p.WaitForExit()
if ($p.ExitCode -ne 0) {
    Write-Host "[ERROR] Impor SQL gagal: $errOut" -ForegroundColor Red
    if ($startedHere) { & $adminExe -h 127.0.0.1 -P 3306 -u root shutdown }
    exit 1
}

Write-Host "`n[4/4] Verifikasi tabel & akun bawaan:" -ForegroundColor Cyan
& $mysqlExe -h 127.0.0.1 -P 3306 -u root -e "USE minersafe; SHOW TABLES; SELECT id, username, role FROM web_accounts LIMIT 5; SELECT id, image_path FROM map_images; SELECT COUNT(*) AS sensor_rows FROM sensor_data_v2;"

if ($startedHere) {
    Write-Host "`nMelakukan graceful shutdown pada MariaDB sementara..." -ForegroundColor Yellow
    & $adminExe -h 127.0.0.1 -P 3306 -u root shutdown
    Start-Sleep -Seconds 2
}

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host "   PEMULIHAN DATABASE SELESAI DENGAN SUKSES!              " -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
