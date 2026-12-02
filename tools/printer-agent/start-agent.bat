@echo off
setlocal
if "%ORBIX_PRINTER_AGENT_TOKEN%"=="" (
  echo Configure ORBIX_PRINTER_AGENT_TOKEN antes de iniciar el agente.
  echo Ejemplo: set ORBIX_PRINTER_AGENT_TOKEN=una-clave-de-al-menos-32-caracteres
  exit /b 1
)
node "%~dp0agent.js"
