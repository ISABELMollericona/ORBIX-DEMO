const http = require("node:http");
const net = require("node:net");
const { spawn } = require("node:child_process");

const host = "127.0.0.1";
const port = Number(process.env.ORBIX_PRINTER_AGENT_PORT || 17841);
const token = process.env.ORBIX_PRINTER_AGENT_TOKEN;

if (!token || token.length < 32) {
  console.error("Configure ORBIX_PRINTER_AGENT_TOKEN with at least 32 characters.");
  process.exit(1);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > 1_000_000) {
        request.destroy();
        reject(new Error("Payload demasiado grande"));
      }
    });
    request.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); } catch { reject(new Error("JSON inválido")); }
    });
  });
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "http://localhost:3000",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
  });
  response.end(JSON.stringify(body));
}

function sendTcp(hostAddress, portNumber, payload) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: hostAddress, port: portNumber, timeout: 5000 });
    socket.on("connect", () => {
      socket.end(payload);
      resolve({ delivered: true });
    });
    socket.on("timeout", () => { socket.destroy(); reject(new Error("La impresora de red no respondió.")); });
    socket.on("error", (error) => reject(new Error(`No se pudo conectar: ${error.message}`)));
  });
}

function sendWindowsPrinter(printerName, payload) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(payload).toString("base64");
    const script = [
      "$ErrorActionPreference = 'Stop'",
      "$bytes = [Convert]::FromBase64String($env:ORBIX_PRINT_PAYLOAD)",
      "$source = @'",
      "using System;",
      "using System.Runtime.InteropServices;",
      "public class OrbixRawPrinter {",
      "[DllImport(\"winspool.drv\", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool OpenPrinter(string pPrinterName, out IntPtr phPrinter, IntPtr pDefault);",
      "[DllImport(\"winspool.drv\", SetLastError=true)] public static extern bool ClosePrinter(IntPtr hPrinter);",
      "[DllImport(\"winspool.drv\", SetLastError=true, CharSet=CharSet.Unicode)] public static extern int StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOC_INFO_1 pDocInfo);",
      "[DllImport(\"winspool.drv\", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr hPrinter);",
      "[DllImport(\"winspool.drv\", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr hPrinter);",
      "[DllImport(\"winspool.drv\", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr hPrinter);",
      "[DllImport(\"winspool.drv\", SetLastError=true)] public static extern bool WritePrinter(IntPtr hPrinter, byte[] pBytes, int dwCount, out int dwWritten);",
      "[StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class DOC_INFO_1 { [MarshalAs(UnmanagedType.LPWStr)] public string pDocName; [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile; [MarshalAs(UnmanagedType.LPWStr)] public string pDataType; }",
      "}",
      "'@",
      "Add-Type -TypeDefinition $source",
      "$handle = [IntPtr]::Zero",
      "if (-not [OrbixRawPrinter]::OpenPrinter($env:ORBIX_PRINTER_NAME, [ref]$handle, [IntPtr]::Zero)) { throw ('No se pudo abrir la impresora: ' + [Runtime.InteropServices.Marshal]::GetLastWin32Error()) }",
      "try {",
      "$doc = New-Object OrbixRawPrinter+DOC_INFO_1",
      "$doc.pDocName = 'ORBIX Printer Test'",
      "$doc.pOutputFile = $null",
      "$doc.pDataType = 'RAW'",
      "if ([OrbixRawPrinter]::StartDocPrinter($handle, 1, $doc) -eq 0) { throw ('No se pudo iniciar el trabajo: ' + [Runtime.InteropServices.Marshal]::GetLastWin32Error()) }",
      "try {",
      "if (-not [OrbixRawPrinter]::StartPagePrinter($handle)) { throw ('No se pudo iniciar la página: ' + [Runtime.InteropServices.Marshal]::GetLastWin32Error()) }",
      "$written = 0",
      "if (-not [OrbixRawPrinter]::WritePrinter($handle, $bytes, $bytes.Length, [ref]$written) -or $written -ne $bytes.Length) { throw 'No se escribieron todos los bytes RAW' }",
      "[OrbixRawPrinter]::EndPagePrinter($handle) | Out-Null",
      "} finally { [OrbixRawPrinter]::EndDocPrinter($handle) | Out-Null }",
      "} finally { [OrbixRawPrinter]::ClosePrinter($handle) | Out-Null }",
      "Write-Output 'OK'",
    ].join("\n");
    const childProcess = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      env: { ...process.env, ORBIX_PRINT_PAYLOAD: encoded, ORBIX_PRINTER_NAME: printerName },
      windowsHide: true,
    });
    let output = "";
    let errorOutput = "";
    childProcess.stdout.on("data", (chunk) => { output += chunk.toString(); });
    childProcess.stderr.on("data", (chunk) => { errorOutput += chunk.toString(); });
    childProcess.on("error", reject);
    childProcess.on("close", (code) => code === 0
      ? resolve({ delivered: true, output: output.trim() })
      : reject(new Error(errorOutput.trim() || `Proceso de impresión terminó con código ${code}`)));
  });
}

function listWindowsPrinters() {
  return new Promise((resolve, reject) => {
    const script = "Get-Printer | Select-Object -ExpandProperty Name | ConvertTo-Json -Compress";
    const process = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      windowsHide: true,
    });
    let output = "";
    let errorOutput = "";
    process.stdout.on("data", (chunk) => { output += chunk.toString(); });
    process.stderr.on("data", (chunk) => { errorOutput += chunk.toString(); });
    process.on("error", reject);
    process.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(errorOutput.trim() || `Proceso de detección terminó con código ${code}`));
        return;
      }
      try {
        const parsed = output.trim() ? JSON.parse(output) : [];
        const names = (Array.isArray(parsed) ? parsed : [parsed])
          .filter((name) => typeof name === "string" && name.trim().length > 0)
          .slice(0, 100);
        resolve(names);
      } catch {
        reject(new Error("No se pudo leer la lista de impresoras de Windows."));
      }
    });
  });
}

const server = http.createServer(async (request, response) => {
  if (request.method === "OPTIONS") {
    response.writeHead(204, {
      "Access-Control-Allow-Origin": "http://localhost:3000",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    });
    response.end();
    return;
  }
  if (request.url === "/printers" && request.method === "GET") {
    const authorization = request.headers.authorization;
    if (!authorization || authorization !== `Bearer ${token}`) {
      sendJson(response, 401, { error: "Token inválido." });
      return;
    }
    const childProcess = spawn("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "Get-Printer -ErrorAction Stop | ForEach-Object { $_.Name }",
    ], { windowsHide: true });
    let output = "";
    let errorOutput = "";
    childProcess.stdout.on("data", (chunk) => { output += chunk.toString(); });
    childProcess.stderr.on("data", (chunk) => { errorOutput += chunk.toString(); });
    childProcess.on("error", (error) => sendJson(response, 500, { error: error.message }));
    childProcess.on("close", (code) => {
      if (code !== 0) {
        sendJson(response, 500, { error: errorOutput.trim() || "No se pudo enumerar impresoras." });
        return;
      }
      const printers = output.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
      sendJson(response, 200, { printers: [...new Set(printers)] });
    });
    return;
  }
  const authorization = request.headers.authorization;
  if (!authorization || authorization !== `Bearer ${token}`) {
    sendJson(response, 401, { error: "Token inválido." });
    return;
  }
  if (request.url === "/printers" && request.method === "GET") {
    try {
      const printers = await listWindowsPrinters();
      sendJson(response, 200, { printers });
    } catch (error) {
      sendJson(response, 500, { error: error instanceof Error ? error.message : "No se pudieron detectar las impresoras." });
    }
    return;
  }
  if (request.url !== "/print" || request.method !== "POST") {
    sendJson(response, 404, { error: "Ruta no encontrada." });
    return;
  }
  try {
    const body = await readJson(request);
    if (typeof body.text !== "string" || body.text.length < 1 || body.text.length > 100_000) {
      sendJson(response, 400, { error: "Texto de impresión inválido." });
      return;
    }
    const payload = Buffer.from(body.text, "utf8");
    if (body.type === "network") {
      if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(body.host || "") ||
          !Number.isSafeInteger(body.port) || body.port < 1 || body.port > 65535) {
        sendJson(response, 400, { error: "Host o puerto inválido." });
        return;
      }
      const result = await sendTcp(body.host, body.port, payload);
      sendJson(response, 200, result);
      return;
    }
    if (body.type === "windows") {
      if (typeof body.printer !== "string" || body.printer.trim().length < 1 || body.printer.length > 200) {
        sendJson(response, 400, { error: "Nombre de impresora inválido." });
        return;
      }
      const result = await sendWindowsPrinter(body.printer.trim(), payload);
      sendJson(response, 200, result);
      return;
    }
    sendJson(response, 400, { error: "Tipo de impresora no soportado." });
  } catch (error) {
    sendJson(response, 500, { error: error instanceof Error ? error.message : "Error de impresión." });
  }
});

server.listen(port, host, () => {
  console.log(`ORBIX Printer Agent escuchando en http://${host}:${port}`);
});
