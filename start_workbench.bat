@echo off
setlocal

cd /d "%~dp0"

set "PYTHON_CMD="

py -3 --version >nul 2>nul
if not errorlevel 1 (
  set "PYTHON_CMD=py -3"
)

if not defined PYTHON_CMD (
  python --version >nul 2>nul
  if not errorlevel 1 (
    set "PYTHON_CMD=python"
  )
)

if not defined PYTHON_CMD (
  echo Python was not found.
  echo.
  echo Install Python 3.11 or newer from:
  echo   https://www.python.org/downloads/
  echo.
  echo During installation, enable:
  echo   Add python.exe to PATH
  echo.
  echo Then open PowerShell here and run:
  echo   python -m pip install -r requirements.txt
  echo.
  pause
  exit /b 9009
)

echo Starting Dark Current Fitting Workbench...
echo Project: %CD%
echo Python: %PYTHON_CMD%
echo.

%PYTHON_CMD% desktop_app.py
set EXIT_CODE=%ERRORLEVEL%

if not "%EXIT_CODE%"=="0" (
  echo.
  echo Workbench exited with error code %EXIT_CODE%.
  echo.
  echo If this is the first run on this computer, install dependencies:
  echo   %PYTHON_CMD% -m pip install -r requirements.txt
  echo.
  pause
)

endlocal
exit /b %EXIT_CODE%
