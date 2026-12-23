@echo off
cd /d "%~dp0"
if not exist node_modules call npm install || goto end
start "" /b cmd /c "timeout /t 6 >nul & start http://localhost:3000"
call npm run dev
:end
pause
