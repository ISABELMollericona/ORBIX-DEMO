'use strict';

// Licencia por huella de hardware, con el mismo flujo que licenseManager.cjs de CHAVIX:
// el primer equipo queda registrado y en cualquier otro la aplicación no abre.
// Se guarda en un JSON (sin módulos nativos) y se usa CIM porque Windows 11 retiró wmic.

const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography').MachineGuid",
  "(Get-CimInstance Win32_DiskDrive | Sort-Object Index | Select-Object -First 1).SerialNumber",
  '(Get-CimInstance Win32_ComputerSystemProduct).UUID',
  '(Get-CimInstance Win32_Processor | Select-Object -First 1).ProcessorId',
].map((line, index) => (index === 0 ? line : `"[" + ${line} + "]"`)).join('\n');

function generateFingerprint() {
  const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
    encoding: 'utf8', timeout: 30000, windowsHide: true,
  });
  const values = [...output.matchAll(/^\[(.*)\]\s*$/gm)].map((match) => match[1].trim());
  // Sin MachineGuid la huella sería igual en varios equipos: mejor fallar.
  if (values.length !== 4 || !values[0]) throw new Error('No se pudo leer la identificación del equipo.');
  return crypto.createHash('sha256').update(values.join('||')).digest('hex');
}

function validateLicense(directory) {
  fs.mkdirSync(path.join(directory, 'logs'), { recursive: true });
  const log = (message) => fs.appendFileSync(
    path.join(directory, 'logs', 'license.log'),
    `[${new Date().toLocaleString('es-BO', { timeZone: 'America/La_Paz' })}] ${message}\n`,
  );
  const file = path.join(directory, 'licencia.json');
  const fingerprint = generateFingerprint();

  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify({ fingerprint, fechaRegistro: new Date().toISOString() }, null, 2));
    log(`Primer equipo registrado: ${fingerprint}`);
    return { valid: true, isFirstRun: true, fingerprint };
  }

  const valid = JSON.parse(fs.readFileSync(file, 'utf8')).fingerprint === fingerprint;
  log(`${valid ? 'ACCESO CONCEDIDO' : 'ACCESO DENEGADO'}: ${fingerprint}`);
  return { valid, isFirstRun: false, fingerprint };
}

module.exports = { validateLicense, generateFingerprint };
