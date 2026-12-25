@echo off
cd /d "%~dp0"
echo Starting Dumbbell Desk on http://localhost:8000 ...
".venv\Scripts\uvicorn.exe" app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload
pause
