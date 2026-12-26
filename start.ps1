# Dumbbell Desk — One-command launcher (uses the project's .venv)
$ErrorActionPreference = "Stop"

if (-not (Test-Path ".env")) {
    Write-Host "Creating .env from .env.example — please paste your Sarvam AI & Twilio keys into .env!" -ForegroundColor Yellow
    Copy-Item ".env.example" ".env"
}

$uvicorn = ".\.venv\Scripts\uvicorn.exe"
if (-not (Test-Path $uvicorn)) {
    Write-Error "Virtual environment not found at .venv\Scripts\uvicorn.exe. Run setup steps in README.md first."
}

Write-Host "Starting Dumbbell Desk on http://localhost:8000 ..." -ForegroundColor Green
& $uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload
