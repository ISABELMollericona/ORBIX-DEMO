const { app, BrowserWindow, ipcMain, dialog, shell, utilityProcess } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');

const { validateLicense, generateFingerprint } = require('./license.cjs');
const licenseRequest = require('./license-solicitud.cjs');
const { configurarImpresion } = require('./printing.cjs');

const APP_ID = 'com.innovasoft.orbix';
// Puerto fijo para que lo guardado en el navegador (impresoras elegidas, menú) no se pierda.
const PORT = 47831;

let mainWindow = null;
let server = null;

// ── Configuración: %APPDATA%\ORBIX\orbix.env (nunca viaja dentro del instalador) ──
function parseEnv(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return values;
}

const isConfigured = (env) => Boolean(env.ORBIX_URL || (env.DATABASE_URL && env.AUTH_SECRET));

function loadConfig() {
  const file = path.join(app.getPath('userData'), 'orbix.env');
  const read = () => (fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {});
  let env = read();
  while (!isConfigured(env)) {
    const choice = dialog.showMessageBoxSync({
      type: 'info',
      title: 'Configurar ORBIX',
      message: 'Falta la configuración de conexión.',
      detail: 'Elige el archivo .env de ORBIX (DATABASE_URL, DIRECT_URL y AUTH_SECRET, o ORBIX_URL si usas un servidor ya publicado).\n\n' +
        `Se copiará a:\n${file}`,
      buttons: ['Elegir archivo', 'Salir'],
      cancelId: 1,
    });
    if (choice === 1) return null;
    const selected = dialog.showOpenDialogSync({
      title: 'Archivo de configuración de ORBIX',
      properties: ['openFile', 'showHiddenFiles'],
    });
    if (!selected) continue;
    const candidate = parseEnv(fs.readFileSync(selected[0], 'utf8'));
    if (!isConfigured(candidate)) {
      dialog.showErrorBox('Archivo incompleto', 'Ese archivo no tiene DATABASE_URL y AUTH_SECRET, ni ORBIX_URL.');
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(selected[0], file);
    env = read();
  }
  return env;
}

// ── Servidor local (equivalente al "php artisan serve" de CHAVIX) ──
function portIsOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

async function startServer(env) {
  if (env.ORBIX_URL) return env.ORBIX_URL;
  if (!app.isPackaged) return 'http://localhost:3000'; // npm run dev en el proyecto
  if (await portIsOpen(PORT)) throw new Error(`El puerto ${PORT} ya está en uso por otro programa.`);

  const directory = path.join(process.resourcesPath, 'server');
  const logDirectory = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(logDirectory, { recursive: true });
  const log = fs.createWriteStream(path.join(logDirectory, 'server.log'), { flags: 'w' });

  server = utilityProcess.fork(path.join(directory, 'server.js'), [], {
    cwd: directory,
    env: { ...process.env, ...env, NODE_ENV: 'production', PORT: String(PORT), HOSTNAME: '127.0.0.1' },
    stdio: 'pipe',
  });
  let exited = false;
  server.stdout?.pipe(log, { end: false });
  server.stderr?.pipe(log, { end: false });
  server.once('exit', () => { exited = true; });

  for (let attempt = 0; attempt < 120 && !exited; attempt += 1) {
    if (await portIsOpen(PORT)) return `http://127.0.0.1:${PORT}`;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`El servidor de ORBIX no arrancó. Revisa:\n${path.join(logDirectory, 'server.log')}`);
}

function createWindow(url, remote) {
  const origin = new URL(url).origin;
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1000,
    minHeight: 640,
    icon: app.isPackaged ? path.join(process.resourcesPath, 'icon.png') : path.join(__dirname, 'build', 'icon.png'),
    frame: false, // los botones de ventana están en la cabecera de ORBIX
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });

  // Enlaces externos (wa.me, correo) van al navegador; la ventana solo muestra ORBIX.
  const isOwn = (target) => { try { return new URL(target).origin === origin; } catch { return false; } };
  const openOutside = (target) => { if (/^(https?|mailto|tel):/i.test(target)) void shell.openExternal(target); };
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (isOwn(target) || target === 'about:blank') return { action: 'allow' };
    openOutside(target);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, target) => {
    if (isOwn(target)) return;
    event.preventDefault();
    openOutside(target);
  });

  // F5 recarga y Alt+flechas navegan, solo con la ventana de ORBIX enfocada.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const history = mainWindow.webContents.navigationHistory;
    if (input.key === 'F5') mainWindow.webContents.reload();
    else if (input.alt && input.key === 'ArrowLeft') history.goBack();
    else if (input.alt && input.key === 'ArrowRight') history.goForward();
    else return;
    event.preventDefault();
  });

  // Servidor publicado (ORBIX_URL) que no responde y sin copia guardada: se espera y se reintenta solo.
  if (remote) {
    const wait = () => { void mainWindow?.loadURL(waitingPage(url)).catch(() => {}); };
    mainWindow.webContents.on('did-fail-load', (event, code, description, target, isMainFrame) => {
      if (isMainFrame && code !== -3 && isOwn(target)) wait(); // -3: navegación cancelada
    });
    mainWindow.webContents.on('did-navigate', (event, target, status) => {
      // La página «Sin conexión» guardada ya reintenta sola: solo se reemplazan errores del servidor.
      if (isOwn(target) && (status === 502 || status === 504)) wait();
    });
  }

  configurarImpresion(url, mainWindow);
  mainWindow.loadURL(url).catch((error) => console.error('No se pudo cargar ORBIX.', error.message));
}

// Pantalla de espera: comprueba el servidor cada 5 segundos y entra cuando responde.
function waitingPage(url) {
  const page = `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><title>ORBIX — Sin conexión</title>
<body style="margin:0;font-family:Segoe UI,sans-serif;background:#eef2f5;color:#1f2d3a;text-align:center">
<div style="-webkit-app-region:drag;height:36px;background:#1a2836;text-align:right">
<button onclick="electronAPI.minimize()" title="Minimizar" style="-webkit-app-region:no-drag;background:none;border:0;color:#c9d6e2;width:42px;height:36px">&#8211;</button>
<button onclick="electronAPI.close()" title="Cerrar" style="-webkit-app-region:no-drag;background:none;border:0;color:#c9d6e2;width:42px;height:36px">&#10005;</button></div>
<h2 style="margin-top:120px">No se puede llegar a ORBIX</h2>
<p>Revisa la conexión a internet. Se vuelve a intentar solo cada pocos segundos.</p>
<button id="b" style="padding:10px 22px;border:0;border-radius:8px;background:#dc2626;color:#fff;font-weight:600">Reintentar ahora</button>
<script>
const url = ${JSON.stringify(url)};
const go = () => location.replace(url);
document.getElementById('b').onclick = go;
setInterval(() => fetch(new URL('/api/salud', url), { mode: 'no-cors', cache: 'no-store' }).then(go).catch(() => {}), 5000);
</script>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(page)}`;
}

ipcMain.on('go-back', () => mainWindow?.webContents.navigationHistory.goBack());
ipcMain.on('go-forward', () => mainWindow?.webContents.navigationHistory.goForward());
ipcMain.on('reload', () => mainWindow?.webContents.reload());
ipcMain.on('minimize', () => mainWindow?.minimize());
ipcMain.on('maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('close', () => mainWindow?.close());

// Lectura previa de orbix.env solo para el interruptor de licencia.
function parseEnvFile() {
  const file = path.join(app.getPath('userData'), 'orbix.env');
  return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
}

function checkLicense() {
  let result;
  try {
    result = validateLicense(app.getPath('userData'));
  } catch (error) {
    dialog.showErrorBox('Error de Sistema', `No se pudo verificar la licencia.\n\n${error.message}`);
    return false;
  }
  if (!result.valid) {
    dialog.showMessageBoxSync({
      type: 'error',
      title: 'Licencia Inválida',
      message: 'Licencia no válida para este dispositivo.',
      detail: `Este software no está autorizado para ejecutarse en este equipo.\n\nContacte al proveedor del software.\n\nFingerprint detectado:\n${result.fingerprint}`,
      buttons: ['Cerrar'],
    });
    return false;
  }
  if (result.isFirstRun) {
    dialog.showMessageBoxSync({
      type: 'info',
      title: 'Dispositivo Registrado',
      message: 'Este equipo ha sido registrado como dispositivo autorizado.',
      detail: 'El software está licenciado para este dispositivo. No podrá ejecutarse en otro equipo sin una nueva licencia.',
      buttons: ['Continuar'],
    });
  }
  return true;
}

// ── Pantalla de licencia: botón «Solicitar licencia» (solo si el interruptor está encendido) ──
function askLicenseKey(message) {
  return new Promise((resolve) => {
    const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const page = `<meta charset="utf-8"><title>Licencia de ORBIX</title><body style="font:14px Segoe UI,sans-serif;margin:24px;color:#222">
<h3 style="margin:0 0 8px">Licencia de ORBIX</h3><p id="m" style="margin:0 0 18px">${escape(message)}</p>
<input id="n" maxlength="120" placeholder="Nombre de este equipo (ej. Caja 1)" aria-label="Nombre de este equipo" style="display:block;width:100%;box-sizing:border-box;padding:9px;margin:0 0 12px">
<button id="b" onclick="this.disabled=true;this.textContent='Enviando…';document.title='solicitar:'+encodeURIComponent(document.getElementById('n').value)" style="padding:10px 20px">Solicitar licencia</button>
<button onclick="document.title='salir'" style="padding:10px 20px">Salir</button>`;
    const win = new BrowserWindow({ width: 460, height: 320, resizable: false, minimizable: false, autoHideMenuBar: true, title: 'Licencia de ORBIX' });
    let answered = false;
    const finish = (value) => { if (answered) return; answered = true; resolve(value); if (!win.isDestroyed()) win.destroy(); };
    // La página responde cambiando su título (los data: URL no admiten #fragmentos).
    win.webContents.on('page-title-updated', (event, title) => {
      if (title.startsWith('solicitar:')) finish(decodeURIComponent(title.slice(10)).trim());
      else if (title === 'salir') finish(false);
    });
    win.on('closed', () => finish(false));
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`);
  });
}

async function checkRequestedLicense(env) {
  // Apagada: ni se lee la huella del equipo (tarda y, si falla, no dejaría abrir ORBIX).
  if (!licenseRequest.isActive(env)) return true;
  let result;
  try {
    result = await licenseRequest.checkLicense({
      directory: app.getPath('userData'), env, fingerprint: generateFingerprint(), ask: askLicenseKey, version: app.getVersion(),
    });
  } catch (error) {
    result = { ok: false, message: error.message };
  }
  if (!result.ok) {
    dialog.showMessageBoxSync({
      type: 'error', title: 'Licencia', message: 'ORBIX no tiene licencia en este equipo.',
      detail: result.message, buttons: ['Cerrar'],
    });
  }
  return result.ok;
}

app.setName('ORBIX');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    const licenseOn = licenseRequest.isActive(parseEnvFile());
    if (licenseOn && !checkLicense()) return app.exit(1);
    const env = loadConfig();
    if (!env) return app.exit(0);
    if (!(await checkRequestedLicense(env))) return app.exit(1);
    validatingLicense = false;
    try {
      createWindow(await startServer(env), Boolean(env.ORBIX_URL));
    } catch (error) {
      dialog.showErrorBox('ORBIX no pudo iniciar', error.message);
      app.exit(1);
    }
  });
}

app.on('will-quit', () => server?.kill());
// Mientras se valida la licencia pueden cerrarse y abrirse ventanas de activación sin salir.
let validatingLicense = true;
app.on('window-all-closed', () => { if (!validatingLicense) app.quit(); });
