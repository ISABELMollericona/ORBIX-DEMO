// ORBIX sin internet: con conexión manda la red; si falla, se usa la copia guardada en este equipo.
// La cola de registros pendientes vive en IndexedDB y este archivo nunca la toca.
const ESTATICO = "orbix-estatico-v1";
const DATOS = "orbix-datos-v1"; // pantallas y consultas del usuario actual
const DUENO = "orbix-dueno-v1";
const MAX_ESTATICO = 1500;
const MAX_DATOS = 400;
const ESPERA = 12_000; // si hay copia, no se espera más que esto

// Textos con los que una pantalla responde 200 aunque no llegó a la base de datos.
const MARCAS = [
  "No se pudo conectar con la base de datos",
  "La base de datos no está configurada",
  "Falta conectar la base de datos",
];

// La zona del programador nunca se guarda en el equipo.
const soloEnLinea = (path) => /^\/(api\/)?programador(\/|$)/.test(path);

// Sube cada vez que se borran las copias, para no guardar respuestas pedidas antes del borrado.
let generacion = 0;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(ESTATICO).then((cache) => cache.add("/orbix-logo.png")).catch(() => {}));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("orbix-") && ![ESTATICO, DATOS, DUENO].includes(name)) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function borrarDatos() {
  generacion += 1;
  await caches.delete(DATOS);
}

async function guardar(nombre, clave, response, desde, maximo) {
  if (response.status !== 200 || response.redirected || desde !== generacion) return;
  try {
    const cache = await caches.open(nombre);
    await cache.put(clave, response);
    if (desde !== generacion) return void (await cache.delete(clave));
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - maximo))) await cache.delete(key);
  } catch {
    // Sin espacio en el equipo: se sigue sin copia.
  }
}

const copiaDe = async (nombre, clave) => (await caches.open(nombre)).match(clave, { ignoreVary: true });

async function hayBase() {
  try {
    return (await fetch("/api/salud", { cache: "no-store", signal: AbortSignal.timeout(8_000) })).ok;
  } catch {
    return false;
  }
}

/** ¿La respuesta dice que el sistema no llegó a la base de datos? */
async function fallida(response) {
  if ([502, 503, 504].includes(response.status)) return true;
  if (response.status === 500) return !(await hayBase());
  const type = response.headers.get("content-type") || "";
  if (response.status !== 200 || !(type.startsWith("text/html") || type.startsWith("text/x-component"))) return false;
  const text = await response.clone().text();
  return MARCAS.some((marca) => text.includes(marca));
}

/** Red primero; la copia entra si la red falla, tarda demasiado o responde que no hay servicio. */
async function redPrimero(request, nombre, maximo, sinCopia) {
  const desde = generacion;
  const clave = request.url;
  const copia = await copiaDe(nombre, clave);
  const red = fetch(request).then(async (response) => {
    if (await fallida(response)) return { response, mala: true };
    void guardar(nombre, clave, response.clone(), desde, maximo);
    return { response, mala: false };
  }).catch(() => null);
  const result = copia
    ? await Promise.race([red, new Promise((resolve) => setTimeout(resolve, ESPERA, null))])
    : await red;
  if (result && !result.mala) return result.response;
  return copia ?? sinCopia(result?.response);
}

async function estatico(request) {
  const copia = await copiaDe(ESTATICO, request.url);
  if (copia) return copia;
  const response = await fetch(request);
  void guardar(ESTATICO, request.url, response.clone(), generacion, MAX_ESTATICO);
  return response;
}

// Navegación interna de Next: si falla, Next carga la pantalla completa y ahí entra la copia.
async function navegacionInterna(request) {
  const response = await fetch(request);
  return (await fallida(response)) ? Response.error() : response;
}

// Menú lateral del sistema en versión corta; en el inicio de sesión no va.
const MENU_SIN_CONEXION = `<aside><a class="marca" href="/"><img src="/orbix-logo.png" alt="ORBIX"></a>
<a href="/">Inicio</a><a href="/ventas">Facturación</a><a href="/caja">Caja y Arqueo</a></aside>`;

function paginaSinConexion(_respuesta, conMenu = true) {
  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ORBIX — Sin conexión</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}html,body{height:100%}
body{font-family:system-ui,'Segoe UI',sans-serif;background:#eef2f5;color:#1f2d3a;display:flex;flex-direction:column}
.cuerpo{flex:1;display:flex;min-height:0}
aside{width:250px;flex:none;background:#0b0f24;color:#dbe1ee;padding:12px}
aside a{display:block;margin:0 0 4px;padding:11px 14px;border-radius:8px;background:transparent;color:inherit;font-weight:600;font-size:14px;text-decoration:none}
aside a:hover{background:#1b2140}
aside .marca,aside .marca:hover{background:#a81f38;text-align:center;margin-bottom:16px;padding:8px}
aside .marca img{height:26px;width:auto;vertical-align:middle}
@media(max-width:1023px){
  .cuerpo{flex-direction:column}
  aside{width:auto;display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:8px}
  aside a,aside .marca{margin:0;padding:9px 12px}
}
.bar{display:none;-webkit-app-region:drag;justify-content:flex-end;height:36px;background:#1a2836}
.bar button{-webkit-app-region:no-drag;background:none;border:0;color:#c9d6e2;width:42px;cursor:pointer}
main{flex:1;display:flex;align-items:center;justify-content:center;padding:24px 16px}
.card{background:#fff;border-radius:16px;box-shadow:0 10px 30px rgba(26,40,54,.12);padding:36px 30px;max-width:460px;width:100%;text-align:center}
h1{font-size:21px;margin-bottom:12px}p{font-size:14px;line-height:1.6;color:#5b6b7a;margin-bottom:18px}
a,.card button{display:inline-block;margin:4px;padding:11px 20px;border-radius:8px;border:0;font:600 14px inherit;cursor:pointer;text-decoration:none;background:#e9eef2;color:#1f2d3a}
.card button{background:#dc2626;color:#fff}
</style></head><body>
<div class="bar" id="bar"><button onclick="electronAPI.minimize()" title="Minimizar">&#8211;</button><button onclick="electronAPI.maximize()" title="Maximizar">&#9633;</button><button onclick="electronAPI.close()" title="Cerrar">&#10005;</button></div>
<div class="cuerpo">${conMenu ? MENU_SIN_CONEXION : ""}<main><div class="card">
<h1>Sin conexión</h1>
<p>Esta pantalla todavía no está guardada en este equipo, por eso no se puede abrir sin internet.<br>Lo que ya registraste sin conexión no se pierde: se enviará solo cuando vuelva.</p>
<button type="button" onclick="location.reload()">Reintentar</button><a href="/">Ir al inicio</a>
<p style="margin:16px 0 0;font-size:12px">Se volverá a intentar solo.</p>
</div></main></div>
<script>
if(window.electronAPI)document.getElementById('bar').style.display='flex';
setInterval(function(){fetch('/api/salud',{cache:'no-store'}).then(function(r){if(r.ok)location.reload()}).catch(function(){})},10000);
</script></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

const sinDatos = (response) => response ?? new Response(
  JSON.stringify({ error: "Sin internet: esta información todavía no está guardada en este equipo.", offline: true }),
  { status: 503, headers: { "Content-Type": "application/json" } },
);

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;

  if (request.method === "POST") {
    // Otro usuario, cierre de sesión o cambio de sucursal: las copias anteriores ya no corresponden.
    if (["/api/auth/login", "/api/auth/logout", "/api/sucursales/context"].includes(path)) {
      event.respondWith(fetch(request).then(async (response) => {
        if (response.ok) await borrarDatos();
        return response;
      }));
    }
    return;
  }
  if (request.method !== "GET") return;
  if (soloEnLinea(path)) return;
  if (path === "/api/salud" || path === "/api/presencia" || (path.startsWith("/api/auth/") && path !== "/api/auth/permissions")) return;
  // El punto de venta guarda su propia copia (lib/offline/ventas-catalogo), con el stock descontado.
  if (path.startsWith("/api/offline/") || path.startsWith("/api/ventas/productos")) return;

  if (path.startsWith("/_next/static/")) {
    event.respondWith(estatico(request));
  } else if (path === "/_next/image" || /\.(png|jpe?g|svg|webp|gif|ico|woff2?)$/i.test(path)) {
    event.respondWith(redPrimero(request, ESTATICO, MAX_ESTATICO, (response) => response ?? Response.error()));
  } else if (request.headers.has("rsc")) {
    event.respondWith(navegacionInterna(request));
  } else if (request.mode === "navigate") {
    if (path.startsWith("/api/")) return;
    if (path === "/login" || path === "/setup") event.respondWith(fetch(request).catch(() => paginaSinConexion(null, false)));
    else event.respondWith(redPrimero(request, DATOS, MAX_DATOS, paginaSinConexion));
  } else if (path.startsWith("/api/")) {
    event.respondWith(redPrimero(request, DATOS, MAX_DATOS, sinDatos));
  }
});

/** Archivos (JS, CSS, letras) que una pantalla necesita para funcionar. */
async function guardarArchivos(html) {
  const cache = await caches.open(ESTATICO);
  const rutas = new Set(Array.from(html.matchAll(/static\/(?:chunks|css|media)\/[^"'\\\s)<>]+/g), ([ruta]) => `/_next/${ruta}`));
  for (const ruta of rutas) {
    if (await cache.match(ruta)) continue;
    try {
      const response = await fetch(ruta);
      if (response.ok) await cache.put(ruta, response);
    } catch {
      // Se guardará cuando se use.
    }
  }
}

async function precargar(urls, desde) {
  for (const url of urls) {
    if (desde !== generacion) return;
    const href = new URL(url, self.location.origin).href;
    if (soloEnLinea(new URL(href).pathname)) continue;
    try {
      const response = await fetch(href, { credentials: "same-origin", signal: AbortSignal.timeout(30_000) });
      if (response.status === 401 || (response.redirected && new URL(response.url).pathname === "/login")) return;
      if (await fallida(response)) continue;
      const html = (response.headers.get("content-type") || "").startsWith("text/html") ? await response.clone().text() : null;
      await guardar(DATOS, href, response, desde, MAX_DATOS);
      if (html) await guardarArchivos(html);
    } catch {
      return; // Se fue la conexión: se completa la próxima vez.
    }
  }
}

self.addEventListener("message", (event) => {
  const { type, usuario, urls } = event.data ?? {};
  if (type !== "precargar" || !usuario || !Array.isArray(urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(DUENO);
    const anterior = await (await cache.match("/dueno"))?.text();
    if (anterior && anterior !== String(usuario)) await borrarDatos();
    await cache.put("/dueno", new Response(String(usuario)));
    await precargar(urls, generacion);
  })());
});
