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

:: Try py launcher first (most reliable on Windows)
py --version >nul 2>&1
if not errorlevel 1 (
    set PYTHON=py
    goto :python_found
)

:: Try python in PATH
python --version >nul 2>&1
if not errorlevel 1 (
    set PYTHON=python
    goto :python_found
)

:: Try known install locations (no quotes in set, quotes only when calling)
if exist "%LOCALAPPDATA%\Programs\Python\Python315\python.exe" (
    set PYTHON=%LOCALAPPDATA%\Programs\Python\Python315\python.exe
    goto :python_found
)
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" (
    set PYTHON=%LOCALAPPDATA%\Programs\Python\Python312\python.exe
    goto :python_found
)
if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" (
    set PYTHON=%LOCALAPPDATA%\Programs\Python\Python311\python.exe
    goto :python_found
)
if exist "%LOCALAPPDATA%\Programs\Python\Python310\python.exe" (
    set PYTHON=%LOCALAPPDATA%\Programs\Python\Python310\python.exe
    goto :python_found
)
if exist "C:\Python312\python.exe" (
    set PYTHON=C:\Python312\python.exe
    goto :python_found
)
if exist "C:\Python311\python.exe" (
    set PYTHON=C:\Python311\python.exe
    goto :python_found
)

echo.
echo  ERROR: Python was not found on this computer.
echo  Download and install it from: https://python.org/downloads
echo  Make sure to check "Add Python to PATH" during installation.
echo.
pause
exit /b 1

:python_found
echo        Found: %PYTHON%
"%PYTHON%" --version

:: ── Create virtual environment ────────────────────────────────────────────
echo.
echo [2/6] Setting up virtual environment...
if not exist "venv\Scripts\activate.bat" (
    "%PYTHON%" -m venv venv
    if errorlevel 1 (
        echo.
        echo  ERROR: Failed to create virtual environment.
        pause
        exit /b 1
    )
    echo        Created.
) else (
    echo        Already exists, skipping.
)

:: ── Activate virtual environment ──────────────────────────────────────────
call venv\Scripts\activate.bat
if errorlevel 1 (
    echo.
    echo  ERROR: Failed to activate virtual environment.
    pause
    exit /b 1
)

:: ── Install dependencies ──────────────────────────────────────────────────
echo.
echo [3/6] Installing dependencies (this may take a minute the first time)...
pip install -r requirements.txt --quiet --disable-pip-version-check
if errorlevel 1 (
    echo.
    echo  ERROR: Failed to install dependencies.
    echo  Try running this manually: pip install -r requirements.txt
    pause
    exit /b 1
)
echo        Done.

:: ── Run migrations ────────────────────────────────────────────────────────
echo.
echo [4/6] Running database migrations...
python manage.py migrate
if errorlevel 1 (
    echo.
    echo  ERROR: Database migration failed.
    pause
    exit /b 1
)

:: ── Seed plans ────────────────────────────────────────────────────────────
echo.
echo [5/6] Seeding subscription plans...
python manage.py seed_plans
echo        Done.

:: ── Detect local IP ───────────────────────────────────────────────────────
echo.
echo [6/6] Detecting your network IP...
set LOCAL_IP=your-pc-ip
for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /C:"IPv4 Address"') do (
    set RAW=%%A
    goto :ip_done
)
:ip_done
:: Strip leading space
for /f "tokens=* delims= " %%B in ("%RAW%") do set LOCAL_IP=%%B

:: ── Start server ──────────────────────────────────────────────────────────
echo.
echo  =========================================
echo.
echo   SERVER IS RUNNING
echo.
echo   Open on this PC    :  http://127.0.0.1:8000
echo   Open on your phone :  http://%LOCAL_IP%:8000
echo.
echo   Your phone must be on the same WiFi as this PC.
echo   Press Ctrl+C in this window to stop the server.
echo.
echo  =========================================
echo.

python manage.py runserver 0.0.0.0:8000

:: ── After server stops ────────────────────────────────────────────────────
echo.
echo  Server has stopped.
echo.
pause
