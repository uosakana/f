@echo off
setlocal

cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found on PATH.
  echo Install Python, then run:
  echo   pip install -r requirements.txt
  pause
  exit /b 1
)

echo Starting Dark Current Fitting Workbench...
echo Project: %CD%
echo.

python desktop_app.py
set EXIT_CODE=%ERRORLEVEL%

if not "%EXIT_CODE%"=="0" (
  echo.
  echo Workbench exited with error code %EXIT_CODE%.
  pause
)

endlocal
exit /b %EXIT_CODE%
