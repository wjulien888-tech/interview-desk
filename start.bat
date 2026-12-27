@echo off
chcp 65001 >nul
title Interview Desk
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20.11 or later is required: https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules call npm install
if errorlevel 1 (
  pause
  exit /b 1
)
start "" http://localhost:4860
node server.js
pause
