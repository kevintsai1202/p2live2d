@echo off
cd /d "%~dp0"
".venv\Scripts\python.exe" maker\local_studio.py
if errorlevel 1 pause
