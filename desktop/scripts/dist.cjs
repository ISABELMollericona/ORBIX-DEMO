// Genera el instalador de ORBIX: compila Next en modo standalone y lo empaqueta con Electron.
// Con ELECTRON_TOOLS=<carpeta con node_modules> reutiliza electron y electron-builder ya instalados.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const desktop = path.resolve(__dirname, '..');
const root = path.resolve(desktop, '..');
const tools = process.env.ELECTRON_TOOLS ? path.resolve(process.env.ELECTRON_TOOLS) : desktop;
const standalone = path.join(root, '.next', 'standalone');
const server = path.join(desktop, 'server');

const run = (args, options = {}) => execFileSync(process.execPath, args, { stdio: 'inherit', cwd: root, ...options });

// 0. Dirección del servidor de licencias (solo se usa si el interruptor LICENCIA_ACTIVA se enciende).
const baked = path.join(desktop, 'licencia-servidor.json');
fs.rmSync(baked, { force: true });
if (process.env.LICENCIA_URL) {
  fs.writeFileSync(baked, JSON.stringify({ url: process.env.LICENCIA_URL }));
  console.log('Dirección del servidor de licencias incluida en este instalador.');
}

// 1. Compilar la aplicación (next build puede tocar tsconfig.json: se restaura).
const tsconfig = path.join(root, 'tsconfig.json');
const original = fs.readFileSync(tsconfig);
try {
  try {
    run([path.join(root, 'node_modules', 'prisma', 'build', 'index.js'), 'generate']);
  } catch (error) {
    // Con "npm run dev" abierto, Windows no deja reemplazar el motor: se usa el cliente ya generado.
    if (!fs.existsSync(path.join(root, 'node_modules', '.prisma', 'client', 'index.js'))) throw error;
    console.warn('AVISO: se usa el cliente Prisma existente. Si cambiaste schema.prisma, cierra el servidor y repite.');
  }
  run([path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next'), 'build'], {
    env: { ...process.env, ORBIX_DESKTOP: '1' },
  });
} finally {
  fs.writeFileSync(tsconfig, original);
}

// 2. Preparar el servidor sin ningún archivo .env.
fs.rmSync(server, { recursive: true, force: true });
fs.cpSync(standalone, server, { recursive: true, dereference: true });
fs.cpSync(path.join(root, '.next', 'static'), path.join(server, '.next', 'static'), { recursive: true });
fs.cpSync(path.join(root, 'public'), path.join(server, 'public'), { recursive: true });
for (const entry of fs.readdirSync(server)) {
  if (entry.startsWith('.env')) fs.rmSync(path.join(server, entry), { force: true });
}

// Restos de "prisma generate" interrumpidos: no se empaquetan.
const prismaClient = path.join(server, 'node_modules', '.prisma', 'client');
for (const entry of fs.readdirSync(prismaClient)) {
  if (/\.tmp\d+$/.test(entry)) fs.rmSync(path.join(prismaClient, entry));
}

// 3. Instalador.
const electronDist = path.join(tools, 'node_modules', 'electron', 'dist');
run([
  path.join(tools, 'node_modules', 'electron-builder', 'cli.js'),
  '--win', '--publish', 'never',
  `-c.electronDist=${electronDist}`,
], { cwd: desktop });
