@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%phase8b1-local-verify.ps1" %*
exit /b %ERRORLEVEL%
