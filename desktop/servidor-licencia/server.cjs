'use strict';
// Servidor de licencias mínimo: POST /solicitar-licencia guarda el pedido y responde {aceptado:true}.
// Sin planes, vencimientos, firmas ni validaciones. Uso: node server.cjs   (PORT, LICENCIA_DATOS opcionales)
// Los pedidos se guardan en un archivo (una línea JSON por pedido). En un hosting con disco temporal
// (p. ej. Render gratis) ese archivo se pierde al reiniciar: allí conviene guardarlos en la base.
// OJO: sin firma, cualquiera que conozca la URL puede enviar pedidos.
const http = require('http');
const fs = require('fs');
const path = require('path');

function crearServidor(archivo = process.env.LICENCIA_DATOS || path.join(__dirname, 'solicitudes.jsonl')) {
  return http.createServer((req, res) => {
    const responder = (codigo, cuerpo) => { res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(cuerpo)); };
    if (req.method === 'GET' && req.url === '/') return responder(200, { ok: true });
    if (req.method !== 'POST' || req.url.split('?')[0] !== '/solicitar-licencia') return responder(404, { aceptado: false, mensaje: 'Ruta no encontrada' });
    let texto = '';
    req.on('data', (parte) => { texto += parte; if (texto.length > 20000) req.destroy(); });
    req.on('end', () => {
      let datos;
      try { datos = JSON.parse(texto); } catch { datos = null; }
      if (!datos || typeof datos !== 'object') return responder(400, { aceptado: false, mensaje: 'Datos no válidos' });
      const campo = (valor) => String(valor ?? '').slice(0, 200);
      const pedido = {
        fecha: new Date().toISOString(), ip: req.socket.remoteAddress,
        plataforma: campo(datos.plataforma), identificador: campo(datos.identificador), modelo: campo(datos.modelo), version: campo(datos.version),
      };
      try { fs.appendFileSync(archivo, JSON.stringify(pedido) + '\n'); } catch (error) { return responder(500, { aceptado: false, mensaje: 'No se pudo guardar el pedido' }); }
      responder(200, { aceptado: true, mensaje: 'Solicitud recibida' });
    });
  });
}

module.exports = { crearServidor };
if (require.main === module) {
  const puerto = process.env.PORT || 3200;
  crearServidor().listen(puerto, () => console.log(`servidor-licencia escuchando en ${puerto}`));
}
