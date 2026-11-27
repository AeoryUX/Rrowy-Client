@echo off
cd /d "%~dp0"
start "Model Test Range" cmd /c "node server.mjs & pause"
