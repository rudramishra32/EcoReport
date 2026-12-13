@echo off
setlocal
cd /d "%~dp0"
echo ========================================
echo          EcoReport setup (Windows)
echo ========================================
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed. Install Node.js 22 LTS from https://nodejs.org/ and reopen this window.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm was not found. Reinstall Node.js 22 LTS with npm included.
  pause
  exit /b 1
)
node -e "const v=process.versions.node.split('.').map(Number); if (!(v[0]>22 || (v[0]===22 && v[1]>=12) || (v[0]===20 && v[1]>=19))) process.exit(1)"
if errorlevel 1 (
  echo ERROR: EcoReport requires Node.js 20.19+ or 22.12+. Install Node.js 22 LTS.
  pause
  exit /b 1
)
echo Installing frontend dependencies...
call npm install
if errorlevel 1 goto failed
echo Installing backend dependencies...
call npm --prefix backend install
if errorlevel 1 goto failed
if not exist .env copy .env.example .env >nul
if not exist backend\.env copy backend\.env.example backend\.env >nul
echo.
echo Setup complete.
echo Frontend preview: run "npm run dev" and open the URL shown.
echo Backend: configure backend\.env with PostgreSQL credentials, then run "npm run db:init --prefix backend".
echo VS Code: open this folder, install recommended extensions, then use Terminal ^> Run Task.
pause
exit /b 0
:failed
echo.
echo Setup failed. Check the error above and your internet connection, then run this file again.
pause
exit /b 1
