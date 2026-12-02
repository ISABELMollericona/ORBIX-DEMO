# ORBIX Printer Agent

Runs a localhost-only print bridge for Windows printer names and network raw printers.

## Start

Set a random token in PowerShell:

```powershell
$env:ORBIX_PRINTER_AGENT_TOKEN = "replace-with-a-random-token-at-least-32-characters"
start-agent.bat
```

The agent listens only on `127.0.0.1:17841`.

## API

`GET /printers`

Returns the installed Windows printer names:

```json
{
  "printers": ["EPSON TM-T20III"]
}
```

`POST /print`

```json
{
  "type": "network",
  "host": "192.168.1.100",
  "port": 9100,
  "text": "ORBIX"
}
```

Authorization: `Bearer <token>`
