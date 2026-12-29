@echo off
setlocal EnableExtensions EnableDelayedExpansion
title MinerSafe Control Center v1.3 - AernestLab Dev

rem Aktifkan warna ANSI di Windows 10/11 CMD & Windows Terminal
for /f "delims=" %%E in ('echo prompt $E^| cmd') do set "ESC=%%E"
set "C_RST=!ESC![0m"
set "C_AMB=!ESC![1;93m"
set "C_GRN=!ESC![1;92m"
set "C_CYN=!ESC![1;96m"
set "C_RED=!ESC![1;91m"
set "C_WHT=!ESC![1;97m"
set "C_DIM=!ESC![90m"

cd /d "%~dp0"
set "ROOT_DIR=%~dp0"
if "!ROOT_DIR:~-1!"=="\" set "ROOT_DIR=!ROOT_DIR:~0,-1!"
set "CONFIG_FILE=!ROOT_DIR!\scripts\local.config.bat"
set "GUIDE_FILE=!ROOT_DIR!\README.md"
set "RESTORE_PS1=!ROOT_DIR!\scripts\restore-database.ps1"
set "STOP_TERM_PS1=!ROOT_DIR!\scripts\stop-terminals.ps1"
set "BACKEND_DIR=!ROOT_DIR!\backend"
set "FRONTEND_DIR=!ROOT_DIR!\frontend"
set "SIM_DIR=!ROOT_DIR!\simulation"
set "DB_SQL=!ROOT_DIR!\database\minersafe.sql"
set "LAN_IP=127.0.0.1"
set "CLI_MODE=0"

call :load_config
call :detect_lan_ip

rem Dukungan argumen CLI opsional untuk pengujian / eksekusi langsung
if /i "%~1"=="--check" ( set "CLI_MODE=1" & call :quick_check & exit /b 0 )
if /i "%~1"=="--start" ( set "CLI_MODE=1" & call :run_system & exit /b 0 )
if /i "%~1"=="--stop"  ( set "CLI_MODE=1" & call :stop_system & exit /b 0 )
if /i "%~1"=="--guide" ( set "CLI_MODE=1" & call :open_guide & exit /b 0 )

:menu
cls
call :load_config
call :detect_lan_ip
call :banner
call :show_dashboard
echo.
echo   !C_WHT!MENU UTAMA!C_RST!
echo   !C_DIM!----------------------------------------------------------------------!C_RST!
echo   !C_AMB![1]!C_RST! !C_WHT!Jalankan MinerSafe!C_RST!       !C_DIM!^(MariaDB + Mosquitto + Backend + Frontend^)!C_RST!
echo   !C_AMB![2]!C_RST! !C_WHT!Matikan MinerSafe!C_RST!        !C_DIM!^(Graceful Shutdown - Aman Anti Korup DB^)!C_RST!
echo   !C_AMB![3]!C_RST! !C_WHT!Quick Check Sistem!C_RST!       !C_DIM!^(Cek Versi Runtime, Path ^& Status Port^)!C_RST!
echo   !C_AMB![4]!C_RST! !C_WHT!Restore Database Bersih!C_RST!  !C_DIM!^(Impor ulang database\minersafe.sql^)!C_RST!
echo   !C_AMB![5]!C_RST! !C_WHT!Panduan Operasional!C_RST!      !C_DIM!^(Ringkasan Cepat ^& Buka README.md^)!C_RST!
echo   !C_AMB![6]!C_RST! !C_WHT!Keluar!C_RST!
echo   !C_DIM!----------------------------------------------------------------------!C_RST!
echo   !C_DIM!Credit :!C_RST! !C_WHT!Adly Absyari ^| AernestLab Dev!C_RST!
echo   !C_DIM!Kontak :!C_RST! !C_CYN!IG @adlyabsyari_!C_RST! !C_DIM!^|!C_RST! !C_CYN!https://profile.aernest.id/adlyabsyari!C_RST!
echo !C_DIM!========================================================================!C_RST!
echo.
choice /c 123456 /n /m "  Pilih menu [1-6]: "
if errorlevel 6 goto :end
if errorlevel 5 ( call :open_guide & goto :menu )
if errorlevel 4 ( call :restore_db & goto :menu )
if errorlevel 3 ( call :quick_check & goto :menu )
if errorlevel 2 ( call :stop_system & goto :menu )
if errorlevel 1 ( call :run_system & goto :menu )
goto :menu

:load_config
if exist "!CONFIG_FILE!" call "!CONFIG_FILE!" >nul 2>&1
if defined NODE_DIR if exist "!NODE_DIR!" (
  echo !PATH! | findstr /i /c:"!NODE_DIR!" >nul 2>&1
  if errorlevel 1 set "PATH=!NODE_DIR!;!PATH!"
)
if exist "D:\Database\node.exe" (
  echo !PATH! | findstr /i /c:"D:\Database" >nul 2>&1
  if errorlevel 1 set "PATH=D:\Database;!PATH!"
)
exit /b 0

:detect_lan_ip
set "LAN_IP=127.0.0.1"
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -notlike '192.168.56.*' -and $_.PrefixOrigin -ne 'WellKnown' } | Select-Object -First 1 -ExpandProperty IPAddress)" 2^>nul`) do (
  if not "%%I"=="" set "LAN_IP=%%I"
)
exit /b 0

:banner
echo !C_DIM!========================================================================!C_RST!
echo !C_AMB!     __  __  ___  _   _  _____  ____   ____    _    _____  _____!C_RST!
echo !C_AMB!    ^|  \/  ^|^|_ _^|^| \ ^| ^|^| ____^|^|  _ \ / ___^|  / \  ^|  ___^|^| ____^|!C_RST!
echo !C_AMB!    ^| ^|\/^| ^| ^| ^| ^|  \^| ^|^|  _^|  ^| ^|_^) ^|\___ \ / _ \ ^| ^|_   ^|  _^|!C_RST!
echo !C_AMB!    ^| ^|  ^| ^| ^| ^| ^| ^|\  ^|^| ^|___ ^|  _ ^<  ___^) / ___ \^|  _^|  ^| ^|___!C_RST!
echo !C_AMB!    ^|_^|  ^|_^|^|___^|^|_^| \_^|^|_____^|^|_^| \_\^|____/_/   \_\_^|    ^|_____^|!C_RST!
echo.
echo   !C_GRN![ CONTROL CENTER ]!C_RST!  !C_WHT!Version 1.3!C_RST!  !C_DIM!^|  Smart Mining IoT Safety Suite!C_RST!
echo   !C_DIM!Credit :!C_RST! !C_WHT!Adly Absyari ^| AernestLab Dev!C_RST!
echo   !C_DIM!Kontak :!C_RST! !C_CYN!IG @adlyabsyari_!C_RST! !C_DIM!^|!C_RST! !C_CYN!https://profile.aernest.id/adlyabsyari!C_RST!
echo !C_DIM!========================================================================!C_RST!
exit /b 0

:show_dashboard
echo   INFORMASI LINGKUNGAN
echo   ----------------------------------------------------------------------
echo   Root Project  : !ROOT_DIR!
if exist "!CONFIG_FILE!" (
  echo   Config Lokal  : SIAP ^(scripts\local.config.bat^)
  echo   Database      : !DB_HOST!:!DB_PORT!/!DB_NAME! ^(database\data^)
  echo   MQTT Broker   : !MQTT_URL! ^(LAN 0.0.0.0:1883 / WS 9001^)
  echo   IP LAN Aktif  : !LAN_IP!
) else (
  echo   Config Lokal  : [MISS] Jalankan Setup_MinerSafe.bat terlebih dahulu!
)
echo.
echo   STATUS LAYANAN LIVE
echo   ----------------------------------------------------------------------
call :port_badge 3306 "MariaDB Database  "
call :port_badge 1883 "Mosquitto MQTT    "
call :port_badge 9001 "Mosquitto WS      "
call :port_badge 5000 "Backend Express   "
call :port_badge 3000 "Frontend React    "
exit /b 0

:get_port_pid
set "_GP_PORT=%~1"
set "_GP_OUT=%~2"
set "!_GP_OUT!="
for /f "tokens=5" %%P in ('netstat -ano 2^>nul ^| findstr /R /C:":!_GP_PORT! .*LISTENING"') do (
  if not defined !_GP_OUT! set "!_GP_OUT!=%%P"
)
exit /b 0

:port_badge
set "_PB_PORT=%~1"
set "_PB_NAME=%~2"
call :get_port_pid !_PB_PORT! _FOUND_PID
if defined _FOUND_PID (
  echo   !C_GRN![RUNNING]!C_RST! !_PB_NAME! !C_DIM!^|!C_RST! Port !C_WHT!!_PB_PORT!!C_RST!  !C_DIM!^|!C_RST! PID !C_CYN!!_FOUND_PID!!C_RST!
) else (
  echo   !C_RED![STOPPED]!C_RST! !_PB_NAME! !C_DIM!^|!C_RST! Port !_PB_PORT!  !C_DIM!^|!C_RST! !C_DIM!-!C_RST!
)
exit /b 0

rem ========================================================================
rem  MENU [1] JALANKAN MINERSAFE
rem ========================================================================
:run_system
if "!CLI_MODE!"=="0" cls
call :banner
echo   [MENU 1] MENJALANKAN EKOSISTEM MINERSAFE
echo   ----------------------------------------------------------------------
if not exist "!CONFIG_FILE!" (
  echo   [ERROR] Config belum ada. Jalankan Setup_MinerSafe.bat terlebih dahulu.
  if "!CLI_MODE!"=="0" pause
  exit /b 1
)
if not exist "!BACKEND_DIR!\package.json" (
  echo   [ERROR] Folder backend tidak ditemukan: !BACKEND_DIR!
  if "!CLI_MODE!"=="0" pause
  exit /b 1
)
if not exist "!FRONTEND_DIR!\package.json" (
  echo   [ERROR] Folder frontend tidak ditemukan: !FRONTEND_DIR!
  if "!CLI_MODE!"=="0" pause
  exit /b 1
)

echo.
echo   [1/4] Menyalakan MariaDB ^(port !DB_PORT!^)...
call :start_mysql

echo.
echo   [2/4] Menyalakan Mosquitto MQTT Broker ^(port 1883 / 9001^)...
call :start_mosquitto

echo.
echo   [3/4] Menjalankan Backend API ^(port 5000^)...
call :start_backend

echo.
echo   [4/4] Menjalankan Frontend Dashboard ^(port 3000^)...
call :start_frontend

echo.
echo   ======================================================================
echo   STATUS AKSES MINERSAFE
echo   ----------------------------------------------------------------------
echo   Dashboard Lokal    : http://localhost:3000
echo   Dashboard Jaringan : http://!LAN_IP!:3000
echo   Backend API        : http://!LAN_IP!:5000
echo   MQTT Broker LAN    : mqtt://!LAN_IP!:1883 ^(WS: 9001^)
echo   Login Admin        : admin / admin
echo   ----------------------------------------------------------------------
echo   Tips: Selalu gunakan menu [2] untuk mematikan sistem dengan aman.
echo   Credit: Adly Absyari ^| AernestLab Dev
echo   IG: @adlyabsyari_ ^| https://profile.aernest.id/adlyabsyari
echo   ======================================================================
if "!CLI_MODE!"=="0" (
  echo.
  echo   Membuka browser dalam 4 detik...
  ping -n 5 127.0.0.1 >nul
  start http://localhost:3000
  pause
)
exit /b 0

:start_mysql
call :get_port_pid !DB_PORT! _DB_PID
if defined _DB_PID (
  echo         [OK] MariaDB sudah berjalan ^(PID !_DB_PID!^).
  exit /b 0
)
if defined MYSQLD_EXE if exist "!MYSQLD_EXE!" (
  if defined MYSQL_INI if exist "!MYSQL_INI!" (
    start "MinerSafe MySQL" /MIN "!MYSQLD_EXE!" --defaults-file="!MYSQL_INI!" --standalone
  ) else (
    start "MinerSafe MySQL" /MIN "!MYSQLD_EXE!" --standalone
  )
  call :wait_port !DB_PORT! 10
  call :get_port_pid !DB_PORT! _DB_PID
  if defined _DB_PID (
    echo         [OK] MariaDB aktif di port !DB_PORT! ^(PID !_DB_PID!^).
  ) else (
    echo         [WARN] MariaDB masih memulai, cek log di !MYSQL_DATA_DIR!\mysql_error.log
  )
  exit /b 0
)
echo         [FAIL] mysqld.exe tidak ditemukan. Jalankan Setup_MinerSafe.bat.
exit /b 1

:start_mosquitto
call :get_port_pid 1883 _MQ_PID
if defined _MQ_PID (
  echo         [OK] Mosquitto sudah berjalan ^(PID !_MQ_PID!^).
  exit /b 0
)
sc query mosquitto >nul 2>&1
if not errorlevel 1 (
  sc start mosquitto >nul 2>&1
  call :wait_port 1883 3
  call :get_port_pid 1883 _MQ_PID
  if defined _MQ_PID (
    echo         [OK] Windows Service Mosquitto aktif ^(PID !_MQ_PID!^).
    exit /b 0
  )
)
if defined MOSQUITTO_EXE if exist "!MOSQUITTO_EXE!" (
  if defined MOSQUITTO_CONF if exist "!MOSQUITTO_CONF!" (
    start "Mosquitto Broker" /MIN "!MOSQUITTO_EXE!" -c "!MOSQUITTO_CONF!" -v
  ) else (
    start "Mosquitto Broker" /MIN "!MOSQUITTO_EXE!" -v
  )
  call :wait_port 1883 5
  call :get_port_pid 1883 _MQ_PID
  if defined _MQ_PID (
    echo         [OK] Mosquitto aktif di port 1883 ^(PID !_MQ_PID!^).
  ) else (
    echo         [WARN] Mosquitto belum terdeteksi di port 1883.
  )
  exit /b 0
)
echo         [FAIL] Mosquitto tidak ditemukan. Jalankan Setup_MinerSafe.bat.
exit /b 1

:start_backend
call :get_port_pid 5000 _BE_PID
if defined _BE_PID (
  echo         [OK] Backend sudah berjalan ^(PID !_BE_PID!^).
  exit /b 0
)
setlocal
if not exist "!PYTHON_BIN!" set "PYTHON_BIN="
set "SIMULATION_DIR=!SIM_DIR!"
start "MinerSafe Backend" /D "!BACKEND_DIR!" cmd /k "title MinerSafe Backend && npm start"
endlocal
call :wait_port 5000 8
call :get_port_pid 5000 _BE_PID
if defined _BE_PID (
  echo         [OK] Backend API aktif di port 5000 ^(PID !_BE_PID!^).
) else (
  echo         [INFO] Jendela Backend dibuka ^(sedang inisialisasi^).
)
exit /b 0

:start_frontend
call :get_port_pid 3000 _FE_PID
if defined _FE_PID (
  echo         [OK] Frontend sudah berjalan ^(PID !_FE_PID!^).
  exit /b 0
)
setlocal
set "HOST=0.0.0.0"
set "BROWSER=none"
start "MinerSafe Frontend" /D "!FRONTEND_DIR!" cmd /k "title MinerSafe Frontend && npm start"
endlocal
echo         [OK] Jendela Frontend dibuka ^(tunggu kompilasi webpack ~10-15 detik^).
exit /b 0

:wait_port
set "_WP_PORT=%~1"
set "_WP_MAX=%~2"
for /l %%T in (1,1,!_WP_MAX!) do (
  netstat -ano 2>nul | findstr /R /C:":!_WP_PORT! .*LISTENING" >nul 2>&1
  if not errorlevel 1 exit /b 0
  ping -n 2 127.0.0.1 >nul
)
exit /b 1

rem ========================================================================
rem  MENU [2] MATIKAN MINERSAFE (GRACEFUL SHUTDOWN)
rem ========================================================================
:stop_system
if "!CLI_MODE!"=="0" cls
call :banner
echo   [MENU 2] MEMATIKAN MINERSAFE SECARA AMAN ^(GRACEFUL SHUTDOWN^)
echo   ----------------------------------------------------------------------

echo.
echo   [1/5] Menghentikan Simulator Python ^(jika berjalan^)...
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"CommandLine LIKE '%%miner_helmets.py%%' OR CommandLine LIKE '%%helm_replika_bridge.py%%'\" -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1
echo         [OK] Simulator/Bridge dipastikan berhenti.

echo.
echo   [2/5] Melakukan Graceful Shutdown pada MariaDB ^(3306^)...
call :get_port_pid !DB_PORT! _DB_PID
if not defined _DB_PID (
  echo         [OK] MariaDB sudah dalam keadaan berhenti.
) else (
  if defined MYSQLADMIN_EXE if exist "!MYSQLADMIN_EXE!" (
    if defined DB_PASSWORD (
      "!MYSQLADMIN_EXE!" -h !DB_HOST! -P !DB_PORT! -u !DB_USER! -p!DB_PASSWORD! shutdown >nul 2>&1
    ) else (
      "!MYSQLADMIN_EXE!" -h !DB_HOST! -P !DB_PORT! -u !DB_USER! shutdown >nul 2>&1
    )
    ping -n 3 127.0.0.1 >nul
    call :get_port_pid !DB_PORT! _DB_PID2
    if not defined _DB_PID2 (
      echo         [OK] MariaDB ditutup bersih ^(InnoDB checkpoint aman^).
    ) else (
      echo         [WARN] MariaDB masih berjalan ^(PID !_DB_PID2!^). Tunggu beberapa detik.
    )
  ) else (
    echo         [WARN] mysqladmin.exe tidak ditemukan. Matikan MySQL secara manual.
  )
)

echo.
echo   [3/5] Menghentikan layanan Mosquitto ^(1883^)...
net stop mosquitto >nul 2>&1

echo.
echo   [4/5] Menutup seluruh terminal layanan ^& terminal aktif selain Control Center...
set "_CLOSED_TERMS=0"
if exist "!STOP_TERM_PS1!" (
  for /f "tokens=2 delims==" %%N in ('powershell -NoProfile -ExecutionPolicy Bypass -File "!STOP_TERM_PS1!" 2^>nul ^| findstr /b "TERMINALS_CLOSED="') do (
    set "_CLOSED_TERMS=%%N"
  )
)
taskkill /FI "WINDOWTITLE eq MinerSafe Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq MinerSafe Frontend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Mosquitto Broker*" /T /F >nul 2>&1
echo         [OK] Terminal aktif selain Control Center ditutup ^(!_CLOSED_TERMS! proses ditutup^).

echo.
echo   [5/5] Memastikan seluruh port layanan ^(1883, 5000, 3000^) bersih...
call :kill_port 1883 "Mosquitto"
call :kill_port 5000 "Backend"
call :kill_port 3000 "Frontend"

echo.
echo   ----------------------------------------------------------------------
echo   STATUS PORT PASCA SHUTDOWN:
call :port_badge 3306 "MariaDB Database  "
call :port_badge 1883 "Mosquitto MQTT    "
call :port_badge 5000 "Backend Express   "
call :port_badge 3000 "Frontend React    "
echo   ----------------------------------------------------------------------
echo   Credit : Adly Absyari ^| AernestLab Dev
echo   Kontak : IG @adlyabsyari_ ^| https://profile.aernest.id/adlyabsyari
if "!CLI_MODE!"=="0" pause
exit /b 0

:kill_port
set "_KP_PORT=%~1"
set "_KP_NAME=%~2"
call :get_port_pid !_KP_PORT! _KP_PID
if not defined _KP_PID (
  echo         [OK] !_KP_NAME! ^(port !_KP_PORT!^) sudah berhenti.
  exit /b 0
)
taskkill /PID !_KP_PID! /T /F >nul 2>&1
ping -n 2 127.0.0.1 >nul
echo         [OK] !_KP_NAME! ^(PID !_KP_PID!, port !_KP_PORT!^) dihentikan.
exit /b 0

rem ========================================================================
rem  MENU [3] QUICK CHECK SISTEM
rem ========================================================================
:quick_check
if "!CLI_MODE!"=="0" cls
call :banner
echo   [MENU 3] QUICK CHECK DEPENDENCY, VERSI ^& KESEHATAN SISTEM
echo   ----------------------------------------------------------------------
echo.
echo   A. KELENGKAPAN FILE ^& KOMPONEN
call :check_item "Config Lokal         " "!CONFIG_FILE!"
call :check_item "Backend package.json " "!BACKEND_DIR!\package.json"
call :check_item "Frontend package.json" "!FRONTEND_DIR!\package.json"
call :check_item "MariaDB Config (.ini)" "!MYSQL_INI!"
call :check_item "Database minersafe   " "!MYSQL_DATA_DIR!\minersafe"
call :check_item "Dump SQL Baseline    " "!DB_SQL!"
call :check_item "Mosquitto Binary     " "!MOSQUITTO_EXE!"
call :check_item "Mosquitto Config     " "!MOSQUITTO_CONF!"
call :check_item "Python Simulator venv" "!PYTHON_BIN!"

echo.
echo   B. VERSI RUNTIME TERDETEKSI
set "_V_NODE=TIDAK DITEMUKAN"
for /f "delims=" %%V in ('node -v 2^>nul') do set "_V_NODE=%%V"
echo   [INFO] Node.js   : !_V_NODE!

set "_V_NPM=TIDAK DITEMUKAN"
for /f "delims=" %%V in ('cmd /c "npm -v" 2^>nul') do set "_V_NPM=%%V"
echo   [INFO] npm       : !_V_NPM!

set "_V_DB=TIDAK DITEMUKAN"
if defined MYSQLD_EXE if exist "!MYSQLD_EXE!" (
  for /f "tokens=3" %%A in ('"!MYSQLD_EXE!" --version 2^>nul') do set "_V_DB=%%A"
)
echo   [INFO] MariaDB   : !_V_DB!

set "_V_PY=TIDAK DITEMUKAN"
set "_V_PYLIBS=cek gagal"
if defined PYTHON_BIN if exist "!PYTHON_BIN!" (
  for /f "delims=" %%V in ('"!PYTHON_BIN!" --version 2^>nul') do set "_V_PY=%%V"
  "!PYTHON_BIN!" -c "import paho.mqtt.client, serial" >nul 2>&1
  if not errorlevel 1 set "_V_PYLIBS=paho-mqtt + pyserial SIAP"
)
echo   [INFO] Python    : !_V_PY! ^(!_V_PYLIBS!^)

echo.
echo   C. STATUS LAYANAN ^& JARINGAN ^(LAN IP: !LAN_IP!^)
call :port_badge 3306 "MariaDB Database  "
call :port_badge 1883 "Mosquitto MQTT    "
call :port_badge 9001 "Mosquitto WS      "
call :port_badge 5000 "Backend Express   "
call :port_badge 3000 "Frontend React    "
echo.
echo   ----------------------------------------------------------------------
echo   Credit : Adly Absyari ^| AernestLab Dev
echo   Kontak : IG @adlyabsyari_ ^| https://profile.aernest.id/adlyabsyari
if "!CLI_MODE!"=="0" pause
exit /b 0

rem ========================================================================
rem  MENU [4] RESTORE DATABASE BERSIH
rem ========================================================================
:restore_db
cls
call :banner
echo   [MENU 4] RESTORE / RESET DATABASE MINERSAFE BERSIH
echo   ----------------------------------------------------------------------
if not exist "!RESTORE_PS1!" (
  echo   [ERROR] Skrip !RESTORE_PS1! tidak ditemukan.
  pause
  exit /b 1
)
echo   Skrip ini akan membangun ulang database "minersafe" pada:
echo     Data Dir : !MYSQL_DATA_DIR!
echo     Sumber   : !DB_SQL!
echo.
echo   [PERINGATAN] Data telemetri baru setelah backup minersafe.sql akan direset.
echo.
choice /c YN /n /m "  Yakin ingin melanjutkan restore database? [Y/N]: "
if errorlevel 2 (
  echo   Restore dibatalkan.
  ping -n 2 127.0.0.1 >nul
  exit /b 0
)
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "!RESTORE_PS1!"
echo.
pause
exit /b 0

rem ========================================================================
rem  MENU [5] PANDUAN OPERASIONAL
rem ========================================================================
:open_guide
if "!CLI_MODE!"=="0" cls
call :banner
echo   [MENU 5] PANDUAN CEPAT OPERASIONAL MINERSAFE
echo   ----------------------------------------------------------------------
echo   1. ALUR HARIAN
echo      - Mulai   : Pilih menu [1] Jalankan MinerSafe
echo      - Tutup   : Pilih menu [2] Matikan MinerSafe ^(WAJIB Graceful Shutdown^)
echo      - Login   : http://localhost:3000  ^(user: admin / pass: admin^)
echo.
echo   2. AKSES JARINGAN LAN ^(ESP32 / LAPTOP / HP^)
echo      - Web Dashboard : http://!LAN_IP!:3000
echo      - Backend API   : http://!LAN_IP!:5000
echo      - MQTT Broker   : !LAN_IP!:1883 ^(TCP^) ^& !LAN_IP!:9001 ^(WebSocket^)
echo.
echo   3. MENYALAKAN MOSQUITTO MANUAL ^(JIKA PERLU^)
echo      - Mode Admin    : net start mosquitto
echo      - Tanpa Admin   : "!MOSQUITTO_EXE!" -c "!MOSQUITTO_CONF!" -v
echo.
echo   4. PINDAH KE LAPTOP BARU
echo      - Jalankan Setup_MinerSafe.bat ^(akan menginstal dependency,
echo        membuat config lokal, dan men-generate Start_MinerSafe.bat otomatis^)
echo   ----------------------------------------------------------------------
echo   Credit : Adly Absyari ^| AernestLab Dev
echo   Kontak : IG @adlyabsyari_ ^| https://profile.aernest.id/adlyabsyari
echo ========================================================================
if "!CLI_MODE!"=="0" (
  echo.
  choice /c OK /n /m "  Tekan [O] untuk buka README.md di Notepad, atau [K] kembali: "
  if errorlevel 2 exit /b 0
  if exist "!GUIDE_FILE!" (
    start "" notepad.exe "!GUIDE_FILE!"
  ) else (
    echo   [ERROR] !GUIDE_FILE! tidak ditemukan.
    pause
  )
)
exit /b 0

:check_item
set "_CI_LABEL=%~1"
set "_CI_PATH=%~2"
if exist "!_CI_PATH!" (
  echo   !C_GRN![OK]  !C_RST! !_CI_LABEL! : !C_DIM!!_CI_PATH!!C_RST!
) else (
  echo   !C_RED![MISS]!C_RST! !_CI_LABEL! : !_CI_PATH!
)
exit /b 0

:end
echo.
echo   Terima kasih telah menggunakan MinerSafe-System ^(Ver 1.3^).
echo   Credit: Adly Absyari ^| AernestLab Dev
echo   IG: @adlyabsyari_ ^| https://profile.aernest.id/adlyabsyari
echo.
endlocal
exit /b 0
