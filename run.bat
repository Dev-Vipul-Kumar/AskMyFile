@echo off
title AskMyFile Local Server
color 0A
cd /d "%~dp0"

echo.
echo  =========================================
echo  AskMyFile - Local Development Server
echo  =========================================
echo.

:: ── Step 1: Migrate ───────────────────────────────────────────────────────
echo [1/3] Running database migrations...
py -3.15 manage.py migrate
if errorlevel 1 (
    echo.
    echo  ERROR: Migration failed.
    pause
    exit /b 1
)
echo  Done.

:: ── Step 2: Seed plans ────────────────────────────────────────────────────
echo.
echo [2/3] Seeding subscription plans...
py -3.15 manage.py seed_plans
echo  Done.

:: ── Step 3: Launch with HTTPS ─────────────────────────────────────────────
echo.
echo [3/3] Starting server...
echo.
echo  =========================================
echo  NOTE: Your browser will show a security
echo  warning the first time. This is normal for
echo  a local certificate. Click "Advanced" then
echo  "Proceed" to open the site.
echo  =========================================
echo.

py -3.15 manage.py runserver_plus 0.0.0.0:8000 --cert-file cert.crt

echo.
echo  Server stopped.
pause
