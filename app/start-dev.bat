@echo off
cd /d %~dp0
echo Starting English Grading at http://localhost:7100
echo Press Ctrl+C to stop both frontend and backend.
npm run dev -- --host 0.0.0.0 --port 7100
pause
