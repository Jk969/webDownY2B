@echo off
setlocal
cd /d "%~dp0"

echo ===================================================
echo       Starting YouTube Downloader Application
echo ===================================================

echo [1/3] Starting Backend Server...
start "YTDL Backend" cmd /k "backend\venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000"

echo [2/3] Starting Frontend Server...
start "YTDL Frontend" cmd /k "cd frontend && npm run dev"

echo [3/3] Waiting for services to launch...
timeout /t 5 >nul

echo Opening Application in Browser...
start http://localhost:5173

echo.
echo Application started! 
echo You can close this window, but keep the other two command windows open.
pause
