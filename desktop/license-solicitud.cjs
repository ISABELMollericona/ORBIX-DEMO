'use strict';

// Licencia por solicitud (diseño simple, igual que el .apk):
//   el equipo manda sus datos a POST {URL}/solicitar-licencia y el servidor solo responde {aceptado}.
//   Sin planes, vencimientos ni firmas. El pedido aceptado se recuerda en licencia-solicitud.json.
//
// ┌──────────────────────────────────────────────────────────────────────────┐
// │  INTERRUPTOR:  LICENCIA_ACTIVA = false  → ORBIX abre normal, sin licencia  │
// │  (ni huella local ni pantalla de solicitud). Para encenderla: ponerlo en   │
// │  true aquí, o ORBIX_LICENCIA_ACTIVA=1 en orbix.env / entorno.              │
// └──────────────────────────────────────────────────────────────────────────┘
const LICENCIA_ACTIVA = false;

const fs = require('fs');
const os = require('os');
const path = require('path');

function isActive(env = {}) {
  const value = String(env.ORBIX_LICENCIA_ACTIVA ?? process.env.ORBIX_LICENCIA_ACTIVA ?? '').trim().toLowerCase();
  if (['1', 'true', 'si', 'sí'].includes(value)) return true;
  if (['0', 'false', 'no'].includes(value)) return false;
  return LICENCIA_ACTIVA;
}

function serverUrl(env = {}, bakedFile = path.join(__dirname, 'licencia-servidor.json')) {
  let baked = {};
  try { baked = JSON.parse(fs.readFileSync(bakedFile, 'utf8')); } catch { /* sin archivo */ }
  return String(baked.url || env.LICENCIA_URL || process.env.LICENCIA_URL || '').replace(/\/+$/, '');
}

async function requestLicense({ url, fingerprint, version = '', fetchImpl = fetch }) {
  const response = await fetchImpl(`${url}/solicitar-licencia`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      plataforma: 'windows',
      identificador: fingerprint,
      modelo: `${os.hostname()} · ${os.platform()} ${os.release()}`,
      version,
    }),
    signal: AbortSignal.timeout(60000), // el plan gratuito de Render tarda ~1 min en despertar
  });
  if (!response.ok) throw new Error(`El servidor respondió HTTP ${response.status}.`);
  const data = await response.json();
  return { aceptado: data?.aceptado === true, mensaje: String(data?.mensaje || '') };
}

/**
 * Devuelve { ok, skipped?, message? }.
 * ask(mensaje) muestra la pantalla de licencia y resuelve true si se pulsó «Solicitar licencia», false si se salió.
 */
async function checkLicense({ directory, env, fingerprint, ask, version, fetchImpl }) {
  if (!isActive(env)) return { ok: true, skipped: true };
  const file = path.join(directory, 'licencia-solicitud.json');
  try {
    if (JSON.parse(fs.readFileSync(file, 'utf8')).identificador === fingerprint) return { ok: true };
  } catch { /* aún no solicitada */ }

  const url = serverUrl(env);
  let message = 'Este equipo todavía no tiene licencia.';
  for (;;) {
    if (!(await ask(message))) return { ok: false, message: 'Solicitud de licencia cancelada.' };
    if (!url) { message = 'Falta la dirección del servidor de licencias (LICENCIA_URL).'; continue; }
    try {
      const result = await requestLicense({ url, fingerprint, version, fetchImpl });
      if (result.aceptado) {
        fs.writeFileSync(file, JSON.stringify({ identificador: fingerprint, fecha: new Date().toISOString() }, null, 2));
        return { ok: true, message: result.mensaje };
      }
      message = result.mensaje || 'El servidor no aceptó la solicitud.';
    } catch (error) {
      message = `No se pudo contactar el servidor de licencias. Revisa la conexión e inténtalo de nuevo. (${error.message})`;
    }
  }
}

module.exports = { checkLicense, isActive, LICENCIA_ACTIVA };
