@echo off
chcp 65001 >nul
title Interview Desk
cd /d "%~dp0app" 2>nul
if not exist "node.exe" (
  echo Please extract the ZIP file first: right-click it, then choose "Extract All".
  pause
  exit /b 1
)
node.exe launcher.mjs
if errorlevel 1 pause
