param(
    [ValidateSet("Install", "Check", "Repair", "ResetDb")]
    [string]$Mode = "Install",
    [switch]$NonInteractive
)

$ErrorActionPreference = "Stop"

$projectRoot  = Split-Path -Parent $PSScriptRoot
$backendDir   = Join-Path $projectRoot "backend"
$frontendDir  = Join-Path $projectRoot "frontend"
$simDir       = Join-Path $projectRoot "simulation"
$uploadsDir   = Join-Path $backendDir  "uploads\maps"
$dbRoot       = Join-Path $projectRoot "database"
$dbDataDir    = Join-Path $dbRoot      "data"
$dbTmpDir     = Join-Path $dbRoot      "tmp"
$dbIni        = Join-Path $dbRoot      "my-minersafe.ini"
$dbSql        = Join-Path $dbRoot      "minersafe.sql"
$localCfgBat  = Join-Path $PSScriptRoot "local.config.bat"
$restorePs1   = Join-Path $PSScriptRoot "restore-database.ps1"
$templateBat  = Join-Path $PSScriptRoot "templates\Start_MinerSafe.template.bat"
$outputStart  = Join-Path $projectRoot  "Start_MinerSafe.bat"

$isAdmin   = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$hasWinget = [bool](Get-Command winget -ErrorAction SilentlyContinue)

function Write-CRLFFile([string]$Path, [string]$Content) {
    $crlf = ($Content -replace "`r`n", "`n") -replace "`n", "`r`n"
    [System.IO.File]::WriteAllText($Path, $crlf, (New-Object System.Text.UTF8Encoding($false)))
}

function Find-NodeDir {
    foreach ($c in @("D:\Database", "$env:ProgramFiles\nodejs", "${env:ProgramFiles(x86)}\nodejs")) {
        if (Test-Path -LiteralPath (Join-Path $c "node.exe")) { return $c }
    }
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd) { return (Split-Path -Parent $cmd.Source) }
    return $null
}

function Find-XamppDir {
    foreach ($c in @("D:\Database\xampp", "C:\xampp", "D:\xampp")) {
        if (Test-Path -LiteralPath (Join-Path $c "mysql\bin\mysqld.exe")) { return $c }
    }
    return $null
}

function Find-MosquittoDir {
    foreach ($c in @("D:\Database\Mosquitto", "$env:ProgramFiles\Mosquitto", "${env:ProgramFiles(x86)}\Mosquitto")) {
        if (Test-Path -LiteralPath (Join-Path $c "mosquitto.exe")) { return $c }
    }
    return $null
}

function Find-PythonExe {
    $candidates = @(
        "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe",
        "$env:LOCALAPPDATA\Programs\Python\Python311\python.exe",
        "$env:LOCALAPPDATA\Programs\Python\Python313\python.exe",
        "C:\Python312\python.exe",
        "C:\Python311\python.exe"
    )
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) { return $c }
    }
    $found = Get-ChildItem "$env:LOCALAPPDATA\Programs\Python" -Filter "python.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.FullName }
    $cmd = Get-Command python -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -notlike "*WindowsApps*") { return $cmd.Source }
    return $null
}

function Ensure-SystemDirectories {
    foreach ($d in @($dbRoot, $dbDataDir, $dbTmpDir, $uploadsDir)) {
        if (-not (Test-Path -LiteralPath $d)) {
            New-Item -Path $d -ItemType Directory -Force | Out-Null
        }
    }
    $gitkeep = Join-Path $uploadsDir ".gitkeep"
    if (-not (Test-Path -LiteralPath $gitkeep)) {
        New-Item -Path $gitkeep -ItemType File -Force | Out-Null
    }
}

function Generate-LocalConfigAndIni([string]$NodeDir, [string]$XamppDir, [string]$MosqDir) {
    $localCfgContent = @"
@echo off
rem ========================================================================
rem  Konfigurasi Lokal MinerSafe-System (Ver 1.3)
rem  Dihasilkan otomatis oleh Setup_MinerSafe.bat
rem  Credit: Adly Absyari | AernestLab Dev
rem  IG: @adlyabsyari_ | https://profile.aernest.id/adlyabsyari
rem ========================================================================

for %%I in ("%~dp0..") do set "MS_ROOT=%%~fI"

set "DB_HOST=127.0.0.1"
set "DB_PORT=3306"
set "DB_USER=root"
set "DB_PASSWORD="
set "DB_NAME=minersafe"

set "MQTT_URL=mqtt://127.0.0.1:1883"
set "MQTT_ENABLED=true"

set "XAMPP_DIR=$XamppDir"
set "MYSQL_EXE=$XamppDir\mysql\bin\mysql.exe"
set "MYSQLD_EXE=$XamppDir\mysql\bin\mysqld.exe"
set "MYSQLADMIN_EXE=$XamppDir\mysql\bin\mysqladmin.exe"
set "MYSQL_INI=%MS_ROOT%\database\my-minersafe.ini"
set "MYSQL_DATA_DIR=%MS_ROOT%\database\data"
set "MYSQL_TMP_DIR=%MS_ROOT%\database\tmp"
set "MYSQL_START_BAT=$XamppDir\mysql_start.bat"
set "MYSQL_STOP_BAT=$XamppDir\mysql_stop.bat"

set "MOSQUITTO_DIR=$MosqDir"
set "MOSQUITTO_EXE=$MosqDir\mosquitto.exe"
set "MOSQUITTO_CONF=$MosqDir\mosquitto.conf"

set "NODE_DIR=$NodeDir"
set "PYTHON_BIN=%MS_ROOT%\simulation\.venv\Scripts\python.exe"
set "SIMULATION_DIR=%MS_ROOT%\simulation"
"@
    Write-CRLFFile -Path $localCfgBat -Content $localCfgContent

    $unixXampp = ($XamppDir -replace '\\', '/')
    $unixData  = ($dbDataDir -replace '\\', '/')
    $unixTmp   = ($dbTmpDir -replace '\\', '/')
    $iniContent = @"
# Konfigurasi MariaDB Khusus MinerSafe-System (Ver 1.3)
# Dihasilkan otomatis oleh Setup_MinerSafe.bat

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
    [System.IO.File]::WriteAllText($dbIni, $iniContent, (New-Object System.Text.UTF8Encoding($false)))
}

function Generate-StartLauncher {
    if (-not (Test-Path -LiteralPath $templateBat)) {
        throw "Template launcher tidak ditemukan: $templateBat"
    }
    $tplContent = [System.IO.File]::ReadAllText($templateBat, [System.Text.Encoding]::UTF8)
    Write-CRLFFile -Path $outputStart -Content $tplContent
}

function Configure-Mosquitto([string]$MosqDir) {
    $mosqConf = Join-Path $MosqDir "mosquitto.conf"
    if (-not (Test-Path -LiteralPath $mosqConf)) { return $false }
    $confText = Get-Content -LiteralPath $mosqConf -Raw
    if ($confText -match "MinerSafe Local & LAN Configuration") { return $true }
    try {
        $bak = "$mosqConf.bak"
        if (-not (Test-Path -LiteralPath $bak)) { Copy-Item -LiteralPath $mosqConf -Destination $bak -Force }
        $block = "`r`n# =================================================================`r`n# MinerSafe Local & LAN Configuration`r`n# =================================================================`r`nlistener 1883 0.0.0.0`r`nallow_anonymous true`r`n`r`nlistener 9001 0.0.0.0`r`nprotocol websockets`r`n"
        Add-Content -LiteralPath $mosqConf -Value $block -Encoding UTF8
        return $true
    } catch {
        Write-Host "      [WARN] Tidak dapat menulis $mosqConf (jalankan sebagai Administrator jika di Program Files)." -ForegroundColor Yellow
        return $false
    }
}

function Ensure-FirewallRules {
    if (-not $isAdmin) { return $false }
    $rules = @(
        @{Name="MinerSafe Frontend (TCP 3000)";     Proto="TCP"; Port=3000},
        @{Name="MinerSafe Backend (TCP 5000)";      Proto="TCP"; Port=5000},
        @{Name="MinerSafe MQTT (TCP 1883)";         Proto="TCP"; Port=1883},
        @{Name="MinerSafe MQTT WS (TCP 9001)";      Proto="TCP"; Port=9001},
        @{Name="MinerSafe Discovery (UDP 41234)";   Proto="UDP"; Port=41234}
    )
    foreach ($r in $rules) {
        if (-not (Get-NetFirewallRule -DisplayName $r.Name -ErrorAction SilentlyContinue)) {
            New-NetFirewallRule -DisplayName $r.Name -Direction Inbound -Protocol $r.Proto -LocalPort $r.Port -Action Allow | Out-Null
        }
    }
    return $true
}

function Show-MinerSafeBanner([string]$Subtitle, [string]$AccentColor = "Yellow") {
    Write-Host ""
    Write-Host "========================================================================" -ForegroundColor DarkGray
    Write-Host "     __  __  ___  _   _  _____  ____   ____    _    _____  _____        " -ForegroundColor $AccentColor
    Write-Host "    |  \/  ||_ _|| \ | || ____||  _ \ / ___|  / \  |  ___|| ____|       " -ForegroundColor $AccentColor
    Write-Host "    | |\/| | | | |  \| ||  _|  | |_) |\___ \ / _ \ | |_   |  _|         " -ForegroundColor $AccentColor
    Write-Host "    | |  | | | | | |\  || |___ |  _ <  ___) / ___ \|  _|  | |___        " -ForegroundColor $AccentColor
    Write-Host "    |_|  |_||___||_| \_||_____||_| \_\|____/_/   \_\_|    |_____|       " -ForegroundColor $AccentColor
    Write-Host ""
    Write-Host "  [ $Subtitle ]  Version 1.3  |  Smart Mining IoT Safety Suite" -ForegroundColor White
    Write-Host "  Credit : Adly Absyari | AernestLab Dev" -ForegroundColor DarkGray
    Write-Host "  Kontak : IG @adlyabsyari_ | https://profile.aernest.id/adlyabsyari" -ForegroundColor Cyan
    Write-Host "========================================================================" -ForegroundColor DarkGray
}

# ========================================================================
#  10-POINT DEEP DIAGNOSTIC ENGINE (READ-ONLY)
# ========================================================================
function Invoke-DeepDiagnostic {
    $diag = [ordered]@{}
    $issues = New-Object System.Collections.Generic.List[string]

    Show-MinerSafeBanner -Subtitle "10-POINT DEEP DIAGNOSTIC" -AccentColor "Cyan"

    function Report-Check([int]$Num, [string]$Key, [string]$Label, [string]$Status, [string]$Detail) {
        $color = switch ($Status) { "OK" { "Green" } "WARN" { "Yellow" } default { "Red" } }
        $tag   = switch ($Status) { "OK" { "[OK]   " } "WARN" { "[WARN] " } default { "[RUSAK]" } }
        Write-Host ("  {0,2}. {1} {2,-26} : {3}" -f $Num, $tag, $Label, $Detail) -ForegroundColor $color
        $diag[$Key] = @{ Status = $Status; Detail = $Detail }
        if ($Status -eq "RUSAK") { $issues.Add($Key) }
    }

    # 1. Struktur Direktori Sistem
    $reqDirs = @($backendDir, $frontendDir, $simDir, $dbRoot, $dbDataDir, $dbTmpDir, $uploadsDir, (Join-Path $PSScriptRoot "templates"))
    $missingDirs = $reqDirs | Where-Object { -not (Test-Path -LiteralPath $_) }
    if ($missingDirs.Count -eq 0 -and (Test-Path -LiteralPath $dbSql)) {
        Report-Check 1 "dirs" "Struktur Direktori" "OK" "Semua folder inti & database\minersafe.sql lengkap"
    } else {
        Report-Check 1 "dirs" "Struktur Direktori" "RUSAK" ("Hilang: " + (($missingDirs | ForEach-Object { Split-Path -Leaf $_ }) -join ", "))
    }

    # 2. Runtime Eksternal
    $nodeDir  = Find-NodeDir
    $xamppDir = Find-XamppDir
    $mosqDir  = Find-MosquittoDir
    $pySys    = Find-PythonExe
    $missRt = @()
    if (-not $nodeDir)  { $missRt += "Node.js" }
    if (-not $xamppDir) { $missRt += "XAMPP/MariaDB" }
    if (-not $mosqDir)  { $missRt += "Mosquitto" }
    if (-not $pySys)    { $missRt += "Python 3" }
    if ($missRt.Count -eq 0) {
        if ($env:PATH -notlike "*$nodeDir*") { $env:PATH = "$nodeDir;$env:PATH" }
        Report-Check 2 "runtime" "Runtime Eksternal" "OK" "Node.js, XAMPP/MariaDB, Mosquitto & Python 3 tersedia"
    } else {
        Report-Check 2 "runtime" "Runtime Eksternal" "RUSAK" ("Belum terpasang: " + ($missRt -join ", "))
    }

    # 3. Sinkronisasi Path Config (local.config.bat & my-minersafe.ini)
    $cfgSyncOk = $true
    $cfgReason = @()
    if (-not (Test-Path -LiteralPath $localCfgBat)) {
        $cfgSyncOk = $false; $cfgReason += "local.config.bat hilang"
    } elseif ($xamppDir) {
        $cfgRaw = Get-Content -LiteralPath $localCfgBat -Raw
        if ($cfgRaw -notmatch [regex]::Escape("XAMPP_DIR=$xamppDir")) { $cfgSyncOk = $false; $cfgReason += "XAMPP_DIR tidak sinkron" }
    }
    if (-not (Test-Path -LiteralPath $dbIni)) {
        $cfgSyncOk = $false; $cfgReason += "my-minersafe.ini hilang"
    } else {
        $iniRaw = Get-Content -LiteralPath $dbIni -Raw
        $expectedUnixData = ($dbDataDir -replace '\\', '/')
        if ($iniRaw -notmatch [regex]::Escape("datadir=`"$expectedUnixData`"")) { $cfgSyncOk = $false; $cfgReason += "datadir di my-minersafe.ini tidak cocok dengan folder saat ini" }
    }
    if ($cfgSyncOk) {
        Report-Check 3 "config" "Sinkronisasi Config" "OK" "local.config.bat & my-minersafe.ini sinkron dengan path aktual"
    } else {
        Report-Check 3 "config" "Sinkronisasi Config" "RUSAK" ($cfgReason -join "; ")
    }

    # 4. Integritas Backend (syntax + require core modules)
    $beOk = $false
    $beDetail = "Node.js tidak tersedia"
    if ($nodeDir) {
        $nodeExe = Join-Path $nodeDir "node.exe"
        $beIdx = Join-Path $backendDir "index.js"
        $chk = & $nodeExe -e "const p=[process.argv[1]]; for(const m of ['express','mysql2','mqtt','cors','multer']){ require(require.resolve(m,{paths:p})); } console.log('BE_OK');" $backendDir 2>&1
        $synOk = $false
        & $nodeExe --check $beIdx 2>$null
        if ($LASTEXITCODE -eq 0) { $synOk = $true }
        if (($chk -join " ") -match "BE_OK" -and $synOk) {
            $beOk = $true; $beDetail = "Sintaks valid & 5 modul inti (express, mysql2, mqtt, cors, multer) sehat"
        } else {
            $beDetail = "node_modules Backend rusak/hilang atau error sintaks"
        }
    }
    Report-Check 4 "backend" "Integritas Backend" $(if ($beOk) { "OK" } else { "RUSAK" }) $beDetail

    # 5. Integritas Frontend (react-scripts + core modules)
    $feOk = $false
    $feDetail = "Node.js tidak tersedia"
    if ($nodeDir) {
        $nodeExe = Join-Path $nodeDir "node.exe"
        $rsCmd = Join-Path $frontendDir "node_modules\.bin\react-scripts.cmd"
        $chkFe = & $nodeExe -e "const p=[process.argv[1]]; for(const m of ['react','react-dom','react-router-dom','axios','leaflet','webpack']){ require.resolve(m,{paths:p}); } console.log('FE_OK');" $frontendDir 2>&1
        if ((Test-Path -LiteralPath $rsCmd) -and (($chkFe -join " ") -match "FE_OK")) {
            $feOk = $true; $feDetail = "react-scripts & paket inti React/Leaflet/Webpack sehat"
        } else {
            $feDetail = "node_modules Frontend hilang atau korup"
        }
    }
    Report-Check 5 "frontend" "Integritas Frontend" $(if ($feOk) { "OK" } else { "RUSAK" }) $feDetail

    # 6. Integritas Python .venv (path pyvenv.cfg + paho-mqtt + pyserial)
    $venvPy  = Join-Path $simDir ".venv\Scripts\python.exe"
    $venvCfg = Join-Path $simDir ".venv\pyvenv.cfg"
    $pyOk = $false
    $pyDetail = "simulation\.venv tidak ditemukan"
    if ((Test-Path -LiteralPath $venvPy) -and (Test-Path -LiteralPath $venvCfg)) {
        $pyCheck = & $venvPy -c "import paho.mqtt.client, serial, sys; print('PY_OK', serial.__version__)" 2>&1
        if (($pyCheck -join " ") -match "PY_OK") {
            # Cek apakah pip shim cocok dengan path saat ini
            $pipOut = & (Join-Path $simDir ".venv\Scripts\pip.exe") --version 2>&1
            if ($LASTEXITCODE -eq 0) {
                $pyOk = $true; $pyDetail = "Python .venv, pip, paho-mqtt & pyserial sehat"
            } else {
                $pyDetail = "Path .venv patah (bekas pindah folder), perlu rebuild"
            }
        } else {
            $pyDetail = "Library paho-mqtt atau pyserial rusak/belum terinstal"
        }
    }
    Report-Check 6 "python_venv" "Python Simulator .venv" $(if ($pyOk) { "OK" } else { "RUSAK" }) $pyDetail

    # 7. Konfigurasi Mosquitto MQTT
    $mqOk = $false
    $mqDetail = "Mosquitto tidak ditemukan"
    if ($mosqDir) {
        $mosqConf = Join-Path $mosqDir "mosquitto.conf"
        if (Test-Path -LiteralPath $mosqConf) {
            $rawMq = Get-Content -LiteralPath $mosqConf -Raw
            if (($rawMq -match "(?m)^\s*listener\s+1883") -and ($rawMq -match "(?m)^\s*allow_anonymous\s+true")) {
                $mqOk = $true; $mqDetail = "listener 1883 & allow_anonymous true aktif di mosquitto.conf"
            } else {
                $mqDetail = "mosquitto.conf masih default (belum mengizinkan koneksi LAN)"
            }
        } else {
            $mqDetail = "mosquitto.conf tidak ditemukan"
        }
    }
    Report-Check 7 "mosquitto" "Konfigurasi Mosquitto" $(if ($mqOk) { "OK" } else { "RUSAK" }) $mqDetail

    # 8. Kesehatan Database MariaDB, InnoDB & Skema 7 Tabel
    $dbStatus = "RUSAK"
    $dbDetail = "XAMPP/MariaDB atau database\data\minersafe belum siap"
    $diag["db_repair_type"] = "reinit"
    if ($xamppDir -and (Test-Path -LiteralPath $dbIni) -and (Test-Path -LiteralPath (Join-Path $dbDataDir "minersafe"))) {
        $mysqldExe = Join-Path $xamppDir "mysql\bin\mysqld.exe"
        $mysqlExe  = Join-Path $xamppDir "mysql\bin\mysql.exe"
        $adminExe  = Join-Path $xamppDir "mysql\bin\mysqladmin.exe"

        $wasRunning = [bool](Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue)
        $startedTemp = $false
        $booted = $wasRunning

        if (-not $wasRunning) {
            Start-Process -FilePath $mysqldExe -ArgumentList "--defaults-file=`"$dbIni`"", "--standalone" -WindowStyle Hidden | Out-Null
            $startedTemp = $true
            for ($i = 0; $i -lt 20; $i++) {
                Start-Sleep -Milliseconds 500
                if (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue) { $booted = $true; break }
            }
        }

        if ($booted) {
            try {
                $tables = (& $mysqlExe -h 127.0.0.1 -P 3306 -u root -N -e "USE minersafe; SHOW TABLES;" 2>&1) | ForEach-Object { $_.ToString().Trim() }
                $expectedTables = @("web_accounts", "users_v2", "sensor_data_v2", "nodes", "map_images", "recap_categories", "recap_records")
                $missingTables = $expectedTables | Where-Object { $_ -notin $tables }

                $corruptTables = @()
                if ($missingTables.Count -eq 0) {
                    $chkTbl = & $mysqlExe -h 127.0.0.1 -P 3306 -u root -N -e "USE minersafe; CHECK TABLE web_accounts, users_v2, sensor_data_v2, nodes, map_images, recap_categories, recap_records;" 2>&1
                    foreach ($line in $chkTbl) {
                        if ($line -match "Error|Corrupt|doesn't exist in engine") { $corruptTables += $line }
                    }
                }

                $adminCount = (& $mysqlExe -h 127.0.0.1 -P 3306 -u root -N -e "SELECT COUNT(*) FROM minersafe.web_accounts WHERE username='admin' AND role='admin';" 2>$null)
                $nodeUniq   = (& $mysqlExe -h 127.0.0.1 -P 3306 -u root -N -e "SHOW INDEX FROM minersafe.nodes WHERE Column_name='device' AND Non_unique=0;" 2>$null)

                if ($corruptTables.Count -gt 0) {
                    $dbStatus = "RUSAK"
                    $dbDetail = "Tabel InnoDB korup terdeteksi (" + $corruptTables.Count + " error)"
                    $diag["db_repair_type"] = "corrupt_reinit"
                } elseif ($missingTables.Count -gt 0 -or [int]($adminCount -as [int]) -lt 1 -or -not $nodeUniq) {
                    $dbStatus = "RUSAK"
                    $parts = @()
                    if ($missingTables.Count -gt 0) { $parts += "tabel kurang: $($missingTables -join ',')" }
                    if ([int]($adminCount -as [int]) -lt 1) { $parts += "akun admin hilang" }
                    if (-not $nodeUniq) { $parts += "UNIQUE nodes.device hilang" }
                    $dbDetail = "Skema tidak lengkap (" + ($parts -join "; ") + ")"
                    $diag["db_repair_type"] = "schema_patch"
                } else {
                    $dbStatus = "OK"
                    $dbDetail = "7/7 tabel lulus CHECK TABLE, akun admin & UNIQUE nodes.device valid"
                    $diag["db_repair_type"] = "none"
                }
            } catch {
                $dbStatus = "RUSAK"
                $dbDetail = "Gagal query database minersafe: $($_.Exception.Message)"
                $diag["db_repair_type"] = "corrupt_reinit"
            } finally {
                if ($startedTemp) {
                    & $adminExe -h 127.0.0.1 -P 3306 -u root shutdown 2>$null
                    Start-Sleep -Seconds 2
                }
            }
        } else {
            $dbStatus = "RUSAK"
            $dbDetail = "MariaDB gagal start pada database\data (indikasi InnoDB korup / my-minersafe.ini salah)"
            $diag["db_repair_type"] = "corrupt_reinit"
        }
    }
    Report-Check 8 "database" "Database & InnoDB" $dbStatus $dbDetail

    # 9. Integritas Launcher Start_MinerSafe.bat
    $startOk = $false
    $startDetail = "Start_MinerSafe.bat belum di-generate"
    if ((Test-Path -LiteralPath $outputStart) -and (Test-Path -LiteralPath $templateBat)) {
        $normOut = ([System.IO.File]::ReadAllText($outputStart) -replace "`r`n", "`n")
        $normTpl = ([System.IO.File]::ReadAllText($templateBat) -replace "`r`n", "`n")
        if ($normOut -eq $normTpl) {
            $startOk = $true; $startDetail = "Start_MinerSafe.bat tersedia & 100% sinkron dengan template resmi"
        } else {
            $startDetail = "Start_MinerSafe.bat versi lama / termodifikasi dari template"
        }
    }
    Report-Check 9 "launcher" "Launcher Start_MinerSafe" $(if ($startOk) { "OK" } else { "RUSAK" }) $startDetail

    # 10. Status Firewall LAN
    $fwRules = Get-NetFirewallRule -Direction Inbound -Enabled True -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -match 'MinerSafe|mosquitto|Node\.js' }
    if ($fwRules) {
        Report-Check 10 "firewall" "Firewall Akses LAN" "OK" ("Rule izin ditemukan (" + ($fwRules | Measure-Object).Count + " aturan aktif)")
    } else {
        Report-Check 10 "firewall" "Firewall Akses LAN" "WARN" "Belum ada rule Firewall LAN (jalankan Setup as Admin jika butuh koneksi ESP32/HP)"
    }

    $okCount = 0
    foreach ($k in @("dirs","runtime","config","backend","frontend","python_venv","mosquitto","database","launcher","firewall")) {
        if ($diag[$k].Status -eq "OK") { $okCount++ }
    }
    Write-Host "------------------------------------------------------------------------"
    $summaryColor = if ($issues.Count -eq 0) { "Green" } else { "Yellow" }
    Write-Host ("  SKOR KESEHATAN : {0}/10 SEHAT | Kerusakan Kritis: {1}" -f $okCount, $issues.Count) -ForegroundColor $summaryColor
    Write-Host "========================================================================" -ForegroundColor Cyan

    return @{ Results = $diag; Issues = $issues; Score = $okCount }
}

# ========================================================================
#  MODE EXECUTION DISPATCHER
# ========================================================================
if ($Mode -eq "Check") {
    $report = Invoke-DeepDiagnostic
    if ($report.Issues.Count -gt 0) {
        Write-Host "`n  Saran: Pilih menu [3] Perbaiki Sistem Otomatis pada Setup_MinerSafe.bat." -ForegroundColor Yellow
        exit 2
    }
    exit 0
}

if ($Mode -eq "ResetDb") {
    Write-Host "`n========================================================================" -ForegroundColor Cyan
    Write-Host "       RESET DATABASE MINERSAFE KE KONDISI BERSIH (ADMIN ONLY)          " -ForegroundColor Cyan
    Write-Host "========================================================================" -ForegroundColor Cyan
    Ensure-SystemDirectories
    $nodeDir  = Find-NodeDir
    $xamppDir = Find-XamppDir
    $mosqDir  = Find-MosquittoDir
    if (-not $xamppDir) { throw "XAMPP/MariaDB tidak ditemukan!" }
    Generate-LocalConfigAndIni -NodeDir $(if($nodeDir){$nodeDir}else{"D:\Database"}) -XamppDir $xamppDir -MosqDir $(if($mosqDir){$mosqDir}else{"D:\Database\Mosquitto"})
    & $restorePs1
    exit $LASTEXITCODE
}

if ($Mode -eq "Repair") {
    $report = Invoke-DeepDiagnostic
    if ($report.Issues.Count -eq 0) {
        Write-Host "`n  [SEHAT] Seluruh komponen sistem sehat (0 kerusakan). Tidak ada perbaikan diperlukan." -ForegroundColor Green
        exit 0
    }

    Write-Host "`n========================================================================" -ForegroundColor Yellow
    Write-Host "          MEMULAI AUTO-REPAIR SELEKTIF ($($report.Issues.Count) KOMPONEN RUSAK)          " -ForegroundColor Yellow
    Write-Host "========================================================================" -ForegroundColor Yellow

    # 1. Directories
    if ($report.Issues.Contains("dirs")) {
        Write-Host "`n[REPAIR] Membuat direktori sistem yang hilang..." -ForegroundColor Cyan
        Ensure-SystemDirectories
        Write-Host "         [OK] Direktori sistem dipulihkan." -ForegroundColor Green
    }

    # 2. Runtime
    if ($report.Issues.Contains("runtime")) {
        Write-Host "`n[REPAIR] Memeriksa & menginstal runtime yang hilang..." -ForegroundColor Cyan
        if (-not (Find-NodeDir) -and $hasWinget)      { winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements --silent }
        if (-not (Find-XamppDir) -and $hasWinget)     { winget install -e --id ApacheFriends.Xampp.8.2 --accept-package-agreements --accept-source-agreements }
        if (-not (Find-MosquittoDir) -and $hasWinget) { winget install -e --id EclipseFoundation.Mosquitto --accept-package-agreements --accept-source-agreements --silent }
        if (-not (Find-PythonExe) -and $hasWinget)    { winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements --silent }
    }

    $nodeDir  = Find-NodeDir
    $xamppDir = Find-XamppDir
    $mosqDir  = Find-MosquittoDir
    $pySys    = Find-PythonExe
    if ($nodeDir -and $env:PATH -notlike "*$nodeDir*") { $env:PATH = "$nodeDir;$env:PATH" }

    # 3. Config & INI
    if ($report.Issues.Contains("config") -and $xamppDir) {
        Write-Host "`n[REPAIR] Menyinkronkan scripts\local.config.bat & database\my-minersafe.ini..." -ForegroundColor Cyan
        Generate-LocalConfigAndIni -NodeDir $(if($nodeDir){$nodeDir}else{"D:\Database"}) -XamppDir $xamppDir -MosqDir $(if($mosqDir){$mosqDir}else{"D:\Database\Mosquitto"})
        Write-Host "         [OK] Config & my-minersafe.ini disinkronkan." -ForegroundColor Green
    }

    # 4. Backend node_modules
    if ($report.Issues.Contains("backend") -and $nodeDir) {
        Write-Host "`n[REPAIR] Memperbaiki Backend node_modules (npm install)..." -ForegroundColor Cyan
        cmd /c "cd /d `"$backendDir`" && npm install"
        Write-Host "         [OK] Backend dependencies selesai diperbaiki." -ForegroundColor Green
    }

    # 5. Frontend node_modules
    if ($report.Issues.Contains("frontend") -and $nodeDir) {
        Write-Host "`n[REPAIR] Memperbaiki Frontend node_modules (npm install)..." -ForegroundColor Cyan
        cmd /c "cd /d `"$frontendDir`" && npm install"
        Write-Host "         [OK] Frontend dependencies selesai diperbaiki." -ForegroundColor Green
    }

    # 6. Python .venv
    if ($report.Issues.Contains("python_venv") -and $pySys) {
        Write-Host "`n[REPAIR] Membangun ulang simulation\.venv bersih..." -ForegroundColor Cyan
        $venvDir = Join-Path $simDir ".venv"
        if (Test-Path -LiteralPath $venvDir) { Remove-Item -LiteralPath $venvDir -Recurse -Force }
        & $pySys -m venv $venvDir
        & (Join-Path $venvDir "Scripts\pip.exe") install --quiet paho-mqtt pyserial
        Write-Host "         [OK] simulation\.venv & paho-mqtt/pyserial pulih." -ForegroundColor Green
    }

    # 7. Mosquitto config
    if ($report.Issues.Contains("mosquitto") -and $mosqDir) {
        Write-Host "`n[REPAIR] Memperbaiki konfigurasi mosquitto.conf..." -ForegroundColor Cyan
        if (Configure-Mosquitto -MosqDir $mosqDir) {
            Write-Host "         [OK] mosquitto.conf berhasil diperbaiki." -ForegroundColor Green
        }
    }

    # 8. Database & InnoDB
    if ($report.Issues.Contains("database") -and $xamppDir) {
        $repType = $report.Results["db_repair_type"]
        if ($repType -eq "schema_patch") {
            Write-Host "`n[REPAIR] Menambal skema/akun admin tanpa menghapus data historis..." -ForegroundColor Cyan
            $mysqldExe = Join-Path $xamppDir "mysql\bin\mysqld.exe"
            $mysqlExe  = Join-Path $xamppDir "mysql\bin\mysql.exe"
            $adminExe  = Join-Path $xamppDir "mysql\bin\mysqladmin.exe"
            $wasRun = [bool](Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue)
            if (-not $wasRun) {
                Start-Process -FilePath $mysqldExe -ArgumentList "--defaults-file=`"$dbIni`"", "--standalone" -WindowStyle Hidden | Out-Null
                for ($i=0; $i -lt 20; $i++) { Start-Sleep -Milliseconds 500; if (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue) { break } }
            }
            $sqlText = [System.IO.File]::ReadAllText($dbSql, [System.Text.Encoding]::UTF8)
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = $mysqlExe
            $psi.Arguments = "-h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4 minersafe"
            $psi.RedirectStandardInput = $true; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
            $p = [System.Diagnostics.Process]::Start($psi)
            $p.StandardInput.Write($sqlText); $p.StandardInput.Close(); $p.WaitForExit()
            & $mysqlExe -h 127.0.0.1 -P 3306 -u root -e "USE minersafe; UPDATE nodes SET device=CONCAT('N',id) WHERE device IS NULL OR TRIM(device)=''; DELETE n1 FROM nodes n1 INNER JOIN nodes n2 ON n1.device=n2.device AND n1.id<n2.id; ALTER TABLE nodes MODIFY COLUMN device VARCHAR(50) NOT NULL, ADD UNIQUE KEY uq_nodes_device (device);" 2>$null
            if (-not $wasRun) { & $adminExe -h 127.0.0.1 -P 3306 -u root shutdown 2>$null; Start-Sleep -Seconds 2 }
            Write-Host "         [OK] Skema database berhasil ditambal." -ForegroundColor Green
        } else {
            # Jika sebelumnya config/my-minersafe.ini baru saja diperbaiki, uji boot MariaDB dulu
            # agar data eksisting yang sebenarnya sehat tidak ikut ter-reset!
            $recoveredByConfig = $false
            if ($report.Issues.Contains("config") -and (Test-Path -LiteralPath (Join-Path $dbDataDir "minersafe"))) {
                $mysqldExe = Join-Path $xamppDir "mysql\bin\mysqld.exe"
                $adminExe  = Join-Path $xamppDir "mysql\bin\mysqladmin.exe"
                $wasRun = [bool](Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue)
                if (-not $wasRun) {
                    Start-Process -FilePath $mysqldExe -ArgumentList "--defaults-file=`"$dbIni`"", "--standalone" -WindowStyle Hidden | Out-Null
                    for ($i=0; $i -lt 16; $i++) {
                        Start-Sleep -Milliseconds 500
                        if (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue) { $recoveredByConfig = $true; break }
                    }
                    if ($recoveredByConfig) {
                        & $adminExe -h 127.0.0.1 -P 3306 -u root shutdown 2>$null
                        Start-Sleep -Seconds 2
                        Write-Host "`n[REPAIR] Database sehat setelah my-minersafe.ini diperbaiki (data eksisting tetap aman!)." -ForegroundColor Green
                    }
                }
            }
            if (-not $recoveredByConfig) {
                Write-Host "`n[REPAIR] Memulihkan database korup (isolasi backup + inisialisasi bersih)..." -ForegroundColor Cyan
                if (Test-Path -LiteralPath $dbDataDir) {
                    $stamp = Get-Date -Format "yyyyMMdd_HHmmss"
                    $corruptBak = Join-Path $dbRoot "data_corrupt_$stamp"
                    Move-Item -LiteralPath $dbDataDir -Destination $corruptBak -Force
                    Write-Host "         [INFO] Data lama diamankan ke: $corruptBak" -ForegroundColor Gray
                }
                & $restorePs1
            }
        }
    }

    # 9. Start_MinerSafe.bat
    if ($report.Issues.Contains("launcher")) {
        Write-Host "`n[REPAIR] Men-generate ulang Start_MinerSafe.bat dari template resmi..." -ForegroundColor Cyan
        Generate-StartLauncher
        Write-Host "         [OK] Start_MinerSafe.bat berhasil dipulihkan." -ForegroundColor Green
    }

    # 10. Firewall (jika Admin)
    Ensure-FirewallRules | Out-Null

    Write-Host "`n  Menjalankan verifikasi ulang pasca Auto-Repair..." -ForegroundColor Cyan
    $after = Invoke-DeepDiagnostic
    if ($after.Issues.Count -eq 0) {
        Write-Host "`n  [SUKSES] Auto-Repair selesai! Semua sistem kembali SEHAT." -ForegroundColor Green
        exit 0
    } else {
        Write-Host "`n  [WARN] Masih tersisa $($after.Issues.Count) masalah yang memerlukan pengecekan manual." -ForegroundColor Yellow
        exit 1
    }
}

# ========================================================================
#  MODE: INSTALL (FRESH SETUP LAPTOP BARU HASIL GIT CLONE)
# ========================================================================
Show-MinerSafeBanner -Subtitle "AUTO-SETUP INSTALLER" -AccentColor "Yellow"
Write-Host "  Project Root : $projectRoot"
Write-Host "  Mode Admin   : $(if ($isAdmin) { 'YA (Administrator)' } else { 'TIDAK (User Biasa)' })"
Write-Host "  Winget       : $(if ($hasWinget) { 'TERSEDIA' } else { 'TIDAK TERSEDIA' })"
Write-Host "------------------------------------------------------------------------"

Write-Host "`n[1/7] Membuat direktori sistem & memeriksa Node.js..." -ForegroundColor Yellow
Ensure-SystemDirectories
$nodeDir = Find-NodeDir
if (-not $nodeDir -and $hasWinget) {
    Write-Host "      Menginstal Node.js LTS via winget..." -ForegroundColor Cyan
    winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements --silent
    $nodeDir = Find-NodeDir
}
if (-not $nodeDir) { Write-Host "      [ERROR] Node.js tidak ditemukan." -ForegroundColor Red; exit 1 }
if ($env:PATH -notlike "*$nodeDir*") { $env:PATH = "$nodeDir;$env:PATH" }
Write-Host "      [OK] Direktori sistem siap | Node.js $(& (Join-Path $nodeDir 'node.exe') -v) ($nodeDir)" -ForegroundColor Green

Write-Host "`n[2/7] Memeriksa XAMPP / MariaDB..." -ForegroundColor Yellow
$xamppDir = Find-XamppDir
if (-not $xamppDir -and $hasWinget) {
    Write-Host "      Menginstal XAMPP via winget..." -ForegroundColor Cyan
    winget install -e --id ApacheFriends.Xampp.8.2 --accept-package-agreements --accept-source-agreements
    $xamppDir = Find-XamppDir
}
if (-not $xamppDir) { Write-Host "      [ERROR] XAMPP/MariaDB tidak ditemukan." -ForegroundColor Red; exit 1 }
Write-Host "      [OK] XAMPP ditemukan di $xamppDir" -ForegroundColor Green

Write-Host "`n[3/7] Memeriksa & mengonfigurasi Mosquitto MQTT..." -ForegroundColor Yellow
$mosqDir = Find-MosquittoDir
if (-not $mosqDir -and $hasWinget) {
    Write-Host "      Menginstal Eclipse Mosquitto via winget..." -ForegroundColor Cyan
    winget install -e --id EclipseFoundation.Mosquitto --accept-package-agreements --accept-source-agreements --silent
    $mosqDir = Find-MosquittoDir
}
if ($mosqDir) {
    Configure-Mosquitto -MosqDir $mosqDir | Out-Null
    Write-Host "      [OK] Mosquitto siap di $mosqDir (LAN 1883 & WS 9001)" -ForegroundColor Green
} else {
    Write-Host "      [WARN] Mosquitto belum terpasang." -ForegroundColor Yellow
    $mosqDir = "C:\Program Files\Mosquitto"
}

Write-Host "`n[4/7] Memeriksa Python 3.12 & virtual environment Simulator..." -ForegroundColor Yellow
$pySys = Find-PythonExe
if (-not $pySys -and $hasWinget) {
    Write-Host "      Menginstal Python 3.12 (user scope) via winget..." -ForegroundColor Cyan
    winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements --silent
    $pySys = Find-PythonExe
}
$venvDir = Join-Path $simDir ".venv"
$venvPy  = Join-Path $venvDir "Scripts\python.exe"
$venvPip = Join-Path $venvDir "Scripts\pip.exe"
if ($pySys) {
    if (-not (Test-Path -LiteralPath $venvPy)) { & $pySys -m venv $venvDir }
    $pyOk = $false
    try { & $venvPy -c "import paho.mqtt.client, serial" 2>$null; if ($LASTEXITCODE -eq 0) { $pyOk = $true } } catch {}
    if (-not $pyOk) { & $venvPip install --quiet paho-mqtt pyserial }
    Write-Host "      [OK] $(& $venvPy --version) (paho-mqtt & pyserial siap)" -ForegroundColor Green
} else {
    Write-Host "      [WARN] Python 3 belum terpasang." -ForegroundColor Yellow
}

Write-Host "`n[5/7] Menghasilkan scripts\local.config.bat & database\my-minersafe.ini..." -ForegroundColor Yellow
Generate-LocalConfigAndIni -NodeDir $nodeDir -XamppDir $xamppDir -MosqDir $mosqDir
Write-Host "      [OK] Konfigurasi lokal & MariaDB tersimpan." -ForegroundColor Green

Write-Host "`n[6/7] Memeriksa npm dependencies & database bersih..." -ForegroundColor Yellow
foreach ($app in @(@{Name="Backend"; Dir=$backendDir}, @{Name="Frontend"; Dir=$frontendDir})) {
    $nm = Join-Path $app.Dir "node_modules"
    if (-not (Test-Path -LiteralPath $nm)) {
        Write-Host "      Menginstal npm dependencies untuk $($app.Name)..." -ForegroundColor Cyan
        cmd /c "cd /d `"$($app.Dir)`" && npm install"
        if ($LASTEXITCODE -ne 0) { Write-Host "      [ERROR] npm install gagal untuk $($app.Name)." -ForegroundColor Red; exit 1 }
    } else {
        Write-Host "      [OK] $($app.Name) node_modules siap." -ForegroundColor Green
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $dbDataDir "minersafe"))) {
    Write-Host "      Menginisialisasi database minersafe bersih (7 tabel + akun admin)..." -ForegroundColor Cyan
    & $restorePs1
    if ($LASTEXITCODE -ne 0) { exit 1 }
} else {
    Write-Host "      [OK] Database database\data\minersafe sudah tersedia." -ForegroundColor Green
}

Write-Host "`n[7/7] Men-generate Start_MinerSafe.bat & cek Firewall..." -ForegroundColor Yellow
Generate-StartLauncher
Write-Host "      [OK] Start_MinerSafe.bat berhasil di-generate di root project!" -ForegroundColor Green
if (Ensure-FirewallRules) {
    Write-Host "      [OK] Aturan Windows Firewall LAN siap." -ForegroundColor Green
} else {
    Write-Host "      [INFO] Aturan Firewall dilewati (bukan mode Administrator)." -ForegroundColor Gray
}

Write-Host "`n========================================================================" -ForegroundColor Green
Write-Host "   SETUP MINERSAFE SELESAI!                                             " -ForegroundColor Green
Write-Host "   Control Center dibuat : Start_MinerSafe.bat                          " -ForegroundColor Green
Write-Host "   Login Admin Bawaan    : admin / admin                                " -ForegroundColor Green
Write-Host "   Credit: Adly Absyari | AernestLab Dev                                " -ForegroundColor DarkGray
Write-Host "   IG: @adlyabsyari_ | https://profile.aernest.id/adlyabsyari           " -ForegroundColor DarkGray
Write-Host "========================================================================" -ForegroundColor Green
