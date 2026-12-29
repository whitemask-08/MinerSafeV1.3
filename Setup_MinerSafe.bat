@echo off
setlocal EnableExtensions EnableDelayedExpansion
title MinerSafe Setup, Diagnostic ^& Repair Center v1.3 - AernestLab Dev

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
set "SETUP_PS1=!ROOT_DIR!\scripts\setup-laptop.ps1"

if not exist "!SETUP_PS1!" (
  echo [ERROR] Skrip setup tidak ditemukan: !SETUP_PS1!
  pause
  exit /b 1
)

rem Dukungan CLI flags untuk eksekusi langsung / pengujian otomatis
if /i "%~1"=="--install"  ( powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode Install -NonInteractive & exit /b !ERRORLEVEL! )
if /i "%~1"=="--auto"     ( powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode Install -NonInteractive & exit /b !ERRORLEVEL! )
if /i "%~1"=="--check"    ( powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode Check   -NonInteractive & exit /b !ERRORLEVEL! )
if /i "%~1"=="--repair"   ( powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode Repair  -NonInteractive & exit /b !ERRORLEVEL! )
if /i "%~1"=="--reset-db" ( powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode ResetDb -NonInteractive & exit /b !ERRORLEVEL! )

:menu
cls
echo !C_DIM!========================================================================!C_RST!
echo !C_CYN!     __  __  ___  _   _  _____  ____   ____    _    _____  _____!C_RST!
echo !C_CYN!    ^|  \/  ^|^|_ _^|^| \ ^| ^|^| ____^|^|  _ \ / ___^|  / \  ^|  ___^|^| ____^|!C_RST!
echo !C_CYN!    ^| ^|\/^| ^| ^| ^| ^|  \^| ^|^|  _^|  ^| ^|_^) ^|\___ \ / _ \ ^| ^|_   ^|  _^|!C_RST!
echo !C_CYN!    ^| ^|  ^| ^| ^| ^| ^| ^|\  ^|^| ^|___ ^|  _ ^<  ___^) / ___ \^|  _^|  ^| ^|___!C_RST!
echo !C_CYN!    ^|_^|  ^|_^|^|___^|^|_^| \_^|^|_____^|^|_^| \_\^|____/_/   \_\_^|    ^|_____^|!C_RST!
echo.
echo   !C_AMB![ SETUP / DIAGNOSTIC / REPAIR ]!C_RST!  !C_WHT!Version 1.3!C_RST!  !C_DIM!^|  IoT Safety Suite!C_RST!
echo   !C_DIM!Credit :!C_RST! !C_WHT!Adly Absyari ^| AernestLab Dev!C_RST!
echo   !C_DIM!Kontak :!C_RST! !C_CYN!IG @adlyabsyari_!C_RST! !C_DIM!^|!C_RST! !C_CYN!https://profile.aernest.id/adlyabsyari!C_RST!
echo !C_DIM!========================================================================!C_RST!
echo   !C_DIM!Root Project :!C_RST! !ROOT_DIR!
if exist "!ROOT_DIR!\Start_MinerSafe.bat" (
  echo   !C_DIM!Control App  :!C_RST! Start_MinerSafe.bat !C_GRN![TERSEDIA]!C_RST!
) else (
  echo   !C_DIM!Control App  :!C_RST! Start_MinerSafe.bat !C_AMB![BELUM DIBUAT - Pilih Menu 1]!C_RST!
)
echo !C_DIM!------------------------------------------------------------------------!C_RST!
echo.
echo   !C_WHT!PILIH MODE OPERASI!C_RST!
echo   !C_DIM!----------------------------------------------------------------------!C_RST!
echo   !C_CYN![1]!C_RST! !C_WHT!Install / Setup Baru!C_RST!       !C_DIM!^(Laptop baru hasil git clone: buat!C_RST!
echo                                   !C_DIM!direktori, DB bersih ^& Start_MinerSafe.bat^)!C_RST!
echo   !C_CYN![2]!C_RST! !C_WHT!Cek Kesehatan Sistem!C_RST!       !C_DIM!^(Deep Diagnostic 10 titik kerusakan^)!C_RST!
echo   !C_CYN![3]!C_RST! !C_WHT!Perbaiki Sistem Otomatis!C_RST!   !C_DIM!^(Auto-Repair hanya komponen yang RUSAK^)!C_RST!
echo   !C_CYN![4]!C_RST! !C_WHT!Reset Database ke Bersih!C_RST!   !C_DIM!^(Kosongkan data -^> 7 tabel + admin saja^)!C_RST!
echo   !C_CYN![5]!C_RST! !C_WHT!Keluar!C_RST!
echo   !C_DIM!----------------------------------------------------------------------!C_RST!
echo   !C_DIM!Tips   : Untuk instalasi pertama / Firewall LAN, jalankan as Administrator.!C_RST!
echo   !C_DIM!Credit :!C_RST! !C_WHT!Adly Absyari ^| AernestLab Dev!C_RST!
echo   !C_DIM!Kontak :!C_RST! !C_CYN!IG @adlyabsyari_!C_RST! !C_DIM!^|!C_RST! !C_CYN!https://profile.aernest.id/adlyabsyari!C_RST!
echo !C_DIM!========================================================================!C_RST!
echo.
choice /c 12345 /n /m "  Pilih menu [1-5]: "
if errorlevel 5 goto :end
if errorlevel 4 goto :do_resetdb
if errorlevel 3 goto :do_repair
if errorlevel 2 goto :do_check
if errorlevel 1 goto :do_install
goto :menu

:do_install
cls
powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode Install
echo.
if "!ERRORLEVEL!"=="0" (
  echo   [SIAP] Jalankan Start_MinerSafe.bat untuk mulai menggunakan MinerSafe!
) else (
  echo   [WARN] Setup berhenti dengan kode error !ERRORLEVEL!.
)
echo.
pause
goto :menu

:do_check
cls
powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode Check
echo.
pause
goto :menu

:do_repair
cls
powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode Repair
echo.
pause
goto :menu

:do_resetdb
cls
echo ========================================================================
echo   [PERINGATAN] RESET DATABASE MINERSAFE KE KONDISI BERSIH
echo ========================================================================
echo   Seluruh data telemetri, user helm, peta, node ^& rekap akan dikosongkan.
echo   Database akan dibangun ulang bersih ^(7 tabel + hanya akun admin/admin^).
echo.
choice /c YN /n /m "  Yakin ingin mereset database ke kondisi bersih? [Y/N]: "
if errorlevel 2 goto :menu
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "!SETUP_PS1!" -Mode ResetDb
echo.
pause
goto :menu

:end
echo.
echo   Terima kasih telah menggunakan MinerSafe-System ^(Ver 1.3^).
echo   Credit: Adly Absyari ^| AernestLab Dev
echo   IG: @adlyabsyari_ ^| https://profile.aernest.id/adlyabsyari
echo.
endlocal
exit /b 0
