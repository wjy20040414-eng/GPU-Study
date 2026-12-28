@echo off
setlocal DisableDelayedExpansion
set "app=%~dp0Launcher\DSHLocal.exe"
if not exist "%app%" (
  echo Extract the whole GPU-Study folder before starting.
  pause
  exit /b 1
)
if /i "%~1"=="--check" (
  "%app%" --check
  exit /b
)
start "" "%app%"
