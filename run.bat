@echo off
title AskMyFile – Local Server
color 0A
cd /d "%~dp0"

echo.
echo  =========================================
echo   AskMyFile – Local Development Server
echo  =========================================
echo.

:: ── Find Python ───────────────────────────────────────────────────────────
echo [1/6] Looking for Python...
set PYTHON=

py --version >nul 2>&1
if not errorlevel 1 (
    set PYTHON=py
    goto :python_found
)

python --version >nul 2>&1
if not errorlevel 1 (
    set PYTHON=python
    goto :python_found
)

if exist "%LOCALAPPDATA%\Programs\Python\Python315\python.exe" (
    set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python315\python.exe"
    goto :python_found
)
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" (
    set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
    goto :python_found
)
if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" (
    set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
    goto :python_found
)
if exist "%LOCALAPPDATA%\Programs\Python\Python310\python.exe" (
    set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python310\python.exe"
    goto :python_found
)

echo.
echo  ERROR: Python was not found.
echo  Install it from https://python.org/downloads
echo  During install check "Add Python to PATH"
echo.
pause
exit /b 1

:python_found
echo        Using: %PYTHON%
"%PYTHON%" --version

:: ── Create virtual environment ────────────────────────────────────────────
echo.
echo [2/6] Setting up virtual environment...
if not exist "venv\Scripts\activate.bat" (
    "%PYTHON%" -m venv venv
    if errorlevel 1 (
        echo.
        echo  ERROR: Could not create virtual environment.
        pause
        exit /b 1
    )
    echo        Created.
) else (
    echo        Already exists, skipping.
)

:: ── Activate ──────────────────────────────────────────────────────────────
call venv\Scripts\activate.bat
if errorlevel 1 (
    echo.
    echo  ERROR: Could not activate virtual environment.
    pause
    exit /b 1
)

:: ── Install dependencies (local list, no psycopg2) ────────────────────────
echo.
echo [3/6] Installing dependencies...
echo        (this takes a minute the first time)
pip install -r requirements-local.txt --quiet --disable-pip-version-check
if errorlevel 1 (
    echo.
    echo  ERROR: Dependency install failed. Full output:
    pip install -r requirements-local.txt
    pause
    exit /b 1
)
echo        Done.

:: ── Migrations ────────────────────────────────────────────────────────────
echo.
echo [4/6] Running database migrations...
python manage.py migrate
if errorlevel 1 (
    echo.
    echo  ERROR: Migration failed.
    pause
    exit /b 1
)

:: ── Seed plans ────────────────────────────────────────────────────────────
echo.
echo [5/6] Seeding subscription plans...
python manage.py seed_plans
echo        Done.

:: ── Detect IP ─────────────────────────────────────────────────────────────
echo.
echo [6/6] Detecting network IP...
set LOCAL_IP=unknown
for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /C:"IPv4 Address"') do (
    set RAW=%%A
    goto :ip_done
)
:ip_done
for /f "tokens=* delims= " %%B in ("%RAW%") do set LOCAL_IP=%%B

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

python manage.py runserver 0.0.0.0:8000

echo.
echo  Server stopped.
pause
