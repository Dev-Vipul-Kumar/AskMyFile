@echo off
title AskMyFile – Local Server
color 0A

echo.
echo  =========================================
echo   AskMyFile – Local Development Server
echo  =========================================
echo.

:: ── Step 1: Go to project folder ──────────────────────────────────────────
cd /d "%~dp0"

:: ── Step 2: Create virtual environment if it doesn't exist ────────────────
if not exist "venv\Scripts\activate.bat" (
    echo [1/5] Creating virtual environment...
    python -m venv venv
    if errorlevel 1 (
        echo.
        echo  ERROR: Python not found. Install Python from https://python.org
        pause
        exit /b 1
    )
    echo       Done.
) else (
    echo [1/5] Virtual environment already exists. Skipping.
)

:: ── Step 3: Activate virtual environment ──────────────────────────────────
echo [2/5] Activating virtual environment...
call venv\Scripts\activate.bat

:: ── Step 4: Install / update dependencies ─────────────────────────────────
echo [3/5] Installing dependencies...
pip install -r requirements.txt --quiet
if errorlevel 1 (
    echo.
    echo  ERROR: Failed to install dependencies.
    pause
    exit /b 1
)
echo       Done.

:: ── Step 5: Apply database migrations ─────────────────────────────────────
echo [4/5] Applying database migrations...
python manage.py migrate --run-syncdb
if errorlevel 1 (
    echo.
    echo  ERROR: Migration failed.
    pause
    exit /b 1
)
echo       Done.

:: ── Step 6: Seed subscription plans (safe to run multiple times) ──────────
python manage.py seed_plans >nul 2>&1

:: ── Step 7: Detect local IP address ───────────────────────────────────────
echo [5/5] Detecting your local IP address...
for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /R /C:"IPv4 Address"') do (
    set LOCAL_IP=%%A
    goto :found_ip
)
:found_ip
:: Trim leading space from IP
set LOCAL_IP=%LOCAL_IP: =%

:: ── Step 8: Start the server ───────────────────────────────────────────────
echo.
echo  =========================================
echo   Server is starting...
echo.
echo   On this PC   : http://127.0.0.1:8000
echo   On your phone: http://%LOCAL_IP%:8000
echo.
echo   Make sure your phone is on the same WiFi.
echo   Press Ctrl+C to stop the server.
echo  =========================================
echo.

python manage.py runserver 0.0.0.0:8000

:: ── If server stops ────────────────────────────────────────────────────────
echo.
echo  Server stopped.
pause
