@echo off
title AskMyFile – Local Server
color 0A
cd /d "%~dp0"

echo.
echo  =========================================
echo   AskMyFile – Local Development Server
echo  =========================================
echo.

:: ── Migrate ───────────────────────────────────────────────────────────────
echo [1/3] Running database migrations...
py -3.15 manage.py migrate
if errorlevel 1 (
    echo.
    echo  ERROR: Migration failed.
    pause
    exit /b 1
)

:: ── Seed plans ────────────────────────────────────────────────────────────
echo.
echo [2/3] Seeding subscription plans...
py -3.15 manage.py seed_plans

:: ── Detect IP ─────────────────────────────────────────────────────────────
echo.
echo [3/3] Detecting network IP...
for /f %%I in ('py -3.15 get_ip.py') do set LOCAL_IP=%%I

:: ── Launch ────────────────────────────────────────────────────────────────
echo.
echo  =========================================
echo.
echo   SERVER IS RUNNING
echo.
echo   This PC    :  http://127.0.0.1:8000
echo   Phone/iPad :  http://%LOCAL_IP%:8000
echo.
echo   Phone must be on the same WiFi as this PC.
echo   Press Ctrl+C to stop.
echo.
echo  =========================================
echo.

py -3.15 manage.py runserver 0.0.0.0:8000

echo.
echo  Server stopped.
pause
