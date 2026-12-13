import { defaultBrandColor } from "@/lib/brand-color";

// Réplica de la página de error de CHAVIX (resources/views/errors/chavix.blade.php).
const titles = { 403: "Acceso denegado", 503: "Servicio no disponible" } as const;

export function errorPage(code: keyof typeof titles, message: string) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ORBIX — ${code} ${titles[code]}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%}
body{font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;background:#eef2f5;color:#1f2d3a;display:flex;flex-direction:column}
.bar{display:none;-webkit-app-region:drag;align-items:center;justify-content:space-between;height:34px;background:#1a2836;padding:0 4px 0 14px;color:#c9d6e2;font-size:13px;font-weight:600;letter-spacing:.5px}
.bar button{-webkit-app-region:no-drag;background:none;border:none;color:#aab;width:38px;height:28px;cursor:pointer}
main{flex:1;display:flex;align-items:center;justify-content:center;padding:24px 16px}
.card{background:#fff;border-radius:16px;box-shadow:0 10px 30px rgba(26,40,54,.12);padding:40px 36px;max-width:480px;width:100%;text-align:center}
.icon{width:76px;height:76px;margin:0 auto 18px;border-radius:50%;background:#fbeaed;display:flex;align-items:center;justify-content:center;color:${defaultBrandColor}}
.code{font-size:13px;font-weight:700;letter-spacing:2px;color:${defaultBrandColor};margin-bottom:6px}
h1{font-size:22px;margin-bottom:10px}
p{font-size:14px;line-height:1.6;color:#5b6b7a;margin-bottom:26px}
.actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.btn{display:inline-flex;align-items:center;gap:8px;padding:11px 20px;border-radius:8px;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer;border:none;text-decoration:none;background:#e9eef2;color:#1f2d3a}
.primary{background:${defaultBrandColor};color:#fff}
.hint{margin-top:18px;font-size:12px;color:#94a3b0}
</style>
</head>
<body>
<div class="bar" id="bar"><span>ORBIX</span><div>
<button onclick="window.electronAPI&&electronAPI.minimize()" title="Minimizar">&#8211;</button>
<button onclick="window.electronAPI&&electronAPI.maximize()" title="Maximizar">&#9633;</button>
<button onclick="window.electronAPI?electronAPI.close():window.close()" title="Cerrar">&#10005;</button>
</div></div>
<main><div class="card">
<div class="icon"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></div>
<div class="code">ERROR ${code}</div>
<h1>${titles[code]}</h1>
<p>${message}</p>
<div class="actions">
<button type="button" class="btn" id="back">&#8592; Volver atrás</button>
<a href="/" class="btn primary">Ir al inicio</a>
</div>
<div class="hint">También puedes pulsar Esc o Alt + &#8592; para volver.</div>
</div></main>
<script>
(function(){
if(window.electronAPI)document.getElementById('bar').style.display='flex';
var fallback=null;
window.addEventListener('beforeunload',function(){clearTimeout(fallback)});
function back(){
if(history.length>1){history.back();fallback=setTimeout(function(){location.href='/'},1500)}
else location.href='/';
}
document.getElementById('back').addEventListener('click',back);
document.addEventListener('keydown',function(e){if(e.key==='Escape'||(e.altKey&&e.key==='ArrowLeft')){e.preventDefault();back()}});
})();
</script>
</body>
</html>`;
}
