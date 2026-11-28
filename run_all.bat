@echo off
title CityWatch RATG-OC Launcher
echo ========================================================
echo   CityWatch: RATG-OC AI Traffic Surveillance Launcher
echo ========================================================
echo.

:: 1. Start FastAPI Backend in a new window
echo [1/2] Starting FastAPI Backend on http://localhost:8000...
start "CityWatch Backend (FastAPI)" cmd /k "cd /d "%~dp0backend" && .\venv\Scripts\activate && python -m uvicorn main:app --host 0.0.0.0 --port 8000"

:: Wait for backend model & pipeline initialization
timeout /t 4 /nobreak >nul

:: 2. Start Next.js Frontend in a new window
echo [2/2] Starting Next.js Frontend on http://localhost:3000...
start "CityWatch Frontend (Next.js)" cmd /k "cd /d "%~dp0frontend" && npm run dev"

:: Wait for Next.js Turbopack ready
timeout /t 5 /nobreak >nul

:: 3. Open Web Browser
echo Opening CityWatch Dashboard in browser...
start http://localhost:3000

echo.
echo ========================================================
echo   All services launched!
echo   - Frontend:  http://localhost:3000
echo   - Backend:   http://localhost:8000
echo   - Legacy UI: http://localhost:8000/dashboard.html
echo ========================================================
echo (Both servers are running in separate windows. Close their windows to stop them.)
pause >nul
