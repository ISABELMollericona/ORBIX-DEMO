// Impresión, PDF, impresoras de red y WhatsApp: portado de main.cjs de CHAVIX.
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const dgram = require('dgram');
const net = require('net');
const { randomUUID } = require('crypto');

let appUrl = 'http://127.0.0.1/';
let mainWindow = null;

function readDnsName(packet, start) {
  const labels = [];
  const visited = new Set();
  let offset = start;
  let nextOffset = null;

  while (offset < packet.length) {
    const length = packet[offset];
    if ((length & 0xc0) === 0xc0) {
      if (offset + 1 >= packet.length) break;
      const pointer = ((length & 0x3f) << 8) | packet[offset + 1];
      if (nextOffset === null) nextOffset = offset + 2;
      if (visited.has(pointer)) break;
      visited.add(pointer);
      offset = pointer;
      continue;
    }
    offset += 1;
    if (length === 0) return { name: labels.join('.'), nextOffset: nextOffset ?? offset };
    if (offset + length > packet.length) break;
    labels.push(packet.toString('utf8', offset, offset + length));
    offset += length;
  }

  return { name: labels.join('.'), nextOffset: nextOffset ?? offset };
}

function parseMdnsPacket(packet, records) {
  if (packet.length < 12) return;
  let offset = 12;
  const questionCount = packet.readUInt16BE(4);
  const recordCount = packet.readUInt16BE(6) + packet.readUInt16BE(8) + packet.readUInt16BE(10);

  for (let index = 0; index < questionCount; index += 1) {
    const question = readDnsName(packet, offset);
    offset = question.nextOffset + 4;
  }

  for (let index = 0; index < recordCount && offset + 10 <= packet.length; index += 1) {
    const decoded = readDnsName(packet, offset);
    const name = decoded.name.toLowerCase();
    offset = decoded.nextOffset;
    const type = packet.readUInt16BE(offset);
    const dataLength = packet.readUInt16BE(offset + 8);
    const dataStart = offset + 10;
    const dataEnd = dataStart + dataLength;
    if (dataEnd > packet.length) return;

    if (type === 12) {
      const target = readDnsName(packet, dataStart).name;
      records.services.set(target.toLowerCase(), { name: target, type: name });
    } else if (type === 33 && dataLength >= 6) {
      const target = readDnsName(packet, dataStart + 6).name;
      records.instances.set(name, {
        name: decoded.name,
        host: target.toLowerCase(),
        port: packet.readUInt16BE(dataStart + 4),
      });
    } else if (type === 1 && dataLength === 4) {
      records.addresses.set(name, [...packet.subarray(dataStart, dataEnd)].join('.'));
    }

    offset = dataEnd;
  }
}

function discoverMdnsPrinters() {
  return new Promise(resolve => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const records = { services: new Map(), instances: new Map(), addresses: new Map() };
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try { socket.close(); } catch (_) {}

      const printers = [];
      for (const [instance, service] of records.services) {
        const details = records.instances.get(instance);
        if (!details) continue;
        const host = records.addresses.get(details.host);
        if (!host) continue;
        const rawService = service.type.includes('_pdl-datastream._tcp.local');
        const name = service.name.replace(/\._(?:ipp|ipps|printer|pdl-datastream)\._tcp\.local\.?$/i, '');
        printers.push({ name: name || host, host, port: rawService ? details.port : 9100 });
      }
      resolve(printers);
    };
    const timer = setTimeout(finish, 2600);

    socket.on('message', packet => parseMdnsPacket(packet, records));
    socket.on('error', finish);
    socket.bind(5353, '0.0.0.0', () => {
      try {
        socket.addMembership('224.0.0.251');
        socket.setMulticastTTL(255);
        const names = ['_ipp._tcp.local', '_ipps._tcp.local', '_printer._tcp.local', '_pdl-datastream._tcp.local'];
        for (const name of names) {
          const labels = name.split('.');
          const encodedName = Buffer.concat(labels.flatMap(label => {
            const value = Buffer.from(label, 'utf8');
            return [Buffer.from([value.length]), value];
          }).concat(Buffer.from([0])));
          const query = Buffer.alloc(12 + encodedName.length + 4);
          query.writeUInt16BE(1, 4);
          encodedName.copy(query, 12);
          query.writeUInt16BE(12, 12 + encodedName.length);
          query.writeUInt16BE(1, 14 + encodedName.length);
          socket.send(query, 5353, '224.0.0.251', () => {});
        }
      } catch (_) {
        finish();
      }
    });
  });
}

function discoverWsdPrinters() {
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    const printers = new Map();
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try { socket.close(); } catch (_) {}
      resolve([...printers.values()]);
    };
    const timer = setTimeout(finish, 2600);

    socket.on('error', finish);
    socket.on('message', packet => {
      const xml = packet.toString('utf8');
      if (!/PrintDeviceType|printer/i.test(xml)) return;
      const xaddrs = xml.match(/<(?:\w+:)?XAddrs[^>]*>([\s\S]*?)<\/(?:\w+:)?XAddrs>/i)?.[1] || '';
      const endpoint = xaddrs.trim().split(/\s+/).find(value => /^https?:\/\//i.test(value));
      if (!endpoint) return;

      try {
        const host = new URL(endpoint).hostname;
        const name = xml.match(/<(?:\w+:)?(?:FriendlyName|ModelName)[^>]*>([\s\S]*?)<\/(?:\w+:)?(?:FriendlyName|ModelName)>/i)?.[1]
          ?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
        printers.set(host, { name: name || 'Impresora de red', host, port: 9100 });
      } catch (_) {}
    });

    socket.bind(0, '0.0.0.0', () => {
      const id = `uuid:${randomUUID()}`;
      const probe = Buffer.from(
        `<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:wprt="http://schemas.microsoft.com/windows/2006/08/wdp/print"><s:Header><a:MessageID>${id}</a:MessageID><a:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</a:To><a:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</a:Action></s:Header><s:Body><d:Probe><d:Types>wprt:PrintDeviceType</d:Types></d:Probe></s:Body></s:Envelope>`
      );
      socket.send(probe, 3702, '239.255.255.250', () => {});
    });
  });
}

ipcMain.handle('discover-network-printers', async () => {
  const results = await Promise.all([discoverMdnsPrinters(), discoverWsdPrinters()]);
  const printers = new Map();
  for (const printer of results.flat()) {
    if (!printers.has(printer.host)) printers.set(printer.host, printer);
  }
  return [...printers.values()];
});

const fs = require('fs');
const os = require('os');

// Renderiza el HTML recibido en una ventana oculta (mismos estilos que la vista previa)
async function _ventanaDocumento(html, size = {}) {
  const win = new BrowserWindow({
    show: false,
    ...(size.width && size.height ? { width: size.width, height: size.height } : {}),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  // base para que funcionen imágenes/estilos con rutas relativas
  const doc = /<base\s/i.test(html) ? html : html.replace(/<head([^>]*)>/i, `<head$1><base href="${appUrl}">`);
  const tmp = path.join(os.tmpdir(), `orbix-doc-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmp, doc, 'utf8');
  await win.loadFile(tmp);
  await new Promise(r => setTimeout(r, 400)); // deja asentar fuentes/imágenes
  win._tmpFile = tmp;
  return win;
}
function _limpiar(win) {
  try { const f = win._tmpFile; win.destroy(); if (f) fs.unlink(f, () => {}); } catch (e) {}
}

function _ticketRaster(bitmap, sourceWidth, sourceHeight, targetWidth, { cutPaper = true, openCashDrawer = false } = {}) {
  targetWidth = Math.max(8, Math.floor(targetWidth / 8) * 8);
  const targetHeight = Math.max(1, Math.round(sourceHeight * targetWidth / sourceWidth));
  const bandHeight = 24;
  const bytesPerColumn = bandHeight / 8;
  const chunks = [Buffer.from([0x1b, 0x40, 0x1b, 0x33, 0x00])];

  for (let yStart = 0; yStart < targetHeight; yStart += bandHeight) {
    const data = Buffer.alloc(targetWidth * bytesPerColumn);
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = Math.min(sourceWidth - 1, Math.floor(x * sourceWidth / targetWidth));
      for (let y = 0; y < bandHeight && yStart + y < targetHeight; y += 1) {
        const sourceY = Math.min(sourceHeight - 1, Math.floor((yStart + y) * sourceHeight / targetHeight));
        const offset = (sourceY * sourceWidth + sourceX) * 4;
        const blue = bitmap[offset];
        const green = bitmap[offset + 1];
        const red = bitmap[offset + 2];
        const alpha = bitmap[offset + 3] / 255;
        const luminance = (0.114 * blue + 0.587 * green + 0.299 * red) * alpha + 255 * (1 - alpha);
        if (luminance < 180) data[x * bytesPerColumn + (y >> 3)] |= 0x80 >> (y & 7);
      }
    }

    chunks.push(Buffer.from([
      0x1b, 0x2a, 0x21,
      targetWidth & 0xff, (targetWidth >> 8) & 0xff
    ]), data, Buffer.from([0x0a]));
  }

  chunks.push(Buffer.from([0x1b, 0x32]));
  // ESC p: pulso para abrir el cajón. GS V: corte de papel (sin corte, solo avanza).
  if (openCashDrawer) chunks.push(Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]));
  chunks.push(Buffer.from(cutPaper ? [0x1d, 0x56, 0x41, 0x00] : [0x0a, 0x0a, 0x0a]));
  return Buffer.concat(chunks);
}

function _enviarRasterAImpresora(host, port, raster) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let terminado = false;
    const finalizar = error => {
      if (terminado) return;
      terminado = true;
      socket.destroy();
      if (error) reject(error);
      else resolve();
    };

    socket.setTimeout(8000, () => finalizar(new Error(`Tiempo agotado al conectar con ${host}:${port}.`)));
    socket.once('error', finalizar);
    socket.connect(port, host, () => {
      socket.end(raster, () => finalizar());
    });
  });
}
// Tamaño de página para printToPDF. OJO: en Electron 21+ printToPDF mide pageSize en PULGADAS
// (antes eran micras). Con { width: 80000, height: 297000 } salía una página de 80 000 pulgadas
// y el PDF del ticket se veía en blanco con zoom 0 %.
const _MM_POR_PULGADA = 25.4;
const _TICKET_ANCHO_MM = 80;
function _tamanoPagina(opts) {
  // 80 mm de ancho para tickets; carta (horizontal o vertical) para documentos e informes
  if (opts && opts.formato === 'thermal') return { width: _TICKET_ANCHO_MM / _MM_POR_PULGADA, height: 297 / _MM_POR_PULGADA };
  return 'Letter';
}

// Ticket: 80 mm de ancho y el largo justo del contenido (como sale de la impresora térmica).
// Mide el documento con el CSS de impresión aplicado y a 80 mm de ancho.
async function _tamanoTicketPdf(win) {
  const anchoPx = Math.round(_TICKET_ANCHO_MM / _MM_POR_PULGADA * 96);
  let altoPx = 0;
  const dbg = win.webContents.debugger;
  try {
    // Alto mínimo: así scrollHeight es el del contenido y no el de la ventana
    win.setContentSize(anchoPx, 40);
    dbg.attach('1.3');
    await dbg.sendCommand('Emulation.setEmulatedMedia', { media: 'print' });
    await new Promise(r => setTimeout(r, 150));
    altoPx = await win.webContents.executeJavaScript(
      'Math.ceil(Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0))');
  } catch (e) {
    console.warn('[PDF] No se pudo medir el ticket:', e && e.message);
  } finally {
    try { await dbg.sendCommand('Emulation.setEmulatedMedia', { media: '' }); } catch (e) {}
    try { dbg.detach(); } catch (e) {}
  }
  // + 8 mm de margen para que nada pase a una segunda página; mínimo 100 mm, máximo 2 m
  const altoMm = Math.min(2000, Math.max(100, (altoPx / 96) * _MM_POR_PULGADA + 8));
  return { width: _TICKET_ANCHO_MM / _MM_POR_PULGADA, height: altoMm / _MM_POR_PULGADA };
}

async function _opcionesPdf(win, opts) {
  opts = opts || {};
  if (opts.formato === 'thermal') {
    return {
      printBackground: true,
      landscape: false,
      pageSize: await _tamanoTicketPdf(win),
      preferCSSPageSize: false,  // el CSS del ticket pide "80mm auto", que printToPDF no sabe medir
      margins: { marginType: 'none' }
    };
  }
  return null;
}

// Lista las impresoras instaladas en Windows (para elegir una por formato: carta / ticket)
ipcMain.handle('list-printers', async (event) => {
  try {
    const lista = await event.sender.getPrintersAsync();
    return lista.map(p => ({ name: p.name, isDefault: !!p.isDefault }));
  } catch (e) {
    return [];
  }
});

// Imprime directo en la impresora (la predeterminada de Windows o la indicada en deviceName)
ipcMain.handle('print-silent', async (event, { html, opts }) => {
  let win;
  try {
    opts = opts || {};
    const impresoras = await event.sender.getPrintersAsync();
    const nombreSolicitado = String(opts.deviceName || '').trim();
    const impresora = nombreSolicitado
      ? impresoras.find(p => p.name === nombreSolicitado)
      : impresoras.find(p => p.isDefault);
    if (!impresora) {
      const disponibles = impresoras.map(p => p.name).join(', ');
      return {
        ok: false,
        error: nombreSolicitado
          ? `La impresora "${nombreSolicitado}" no está disponible en Electron. Disponibles: ${disponibles || 'ninguna'}.`
          : 'Windows no tiene una impresora predeterminada disponible.'
      };
    }
    console.log(`[Print] Enviando a "${impresora.name}" (solicitada: "${nombreSolicitado || 'predeterminada'}")`);
    win = await _ventanaDocumento(html);
    const esTermico = opts.formato === 'thermal';
    const resultado = await new Promise(resolve => {
      win.webContents.print({
        silent: true,
        printBackground: true,
        deviceName: impresora.name,
        landscape: !!opts.landscape,
        // La Epson TM-T20IV gestiona el rollo desde su controlador. Forzar un
        // tamaño custom de 80x297 mm hacía que Windows registrara 0 páginas
        // impresas aunque el trabajo terminara sin código de error.
        ...(esTermico
          ? { usePrinterDefaultPageSize: true }
          : { pageSize: _tamanoPagina(opts) }),
        margins: { marginType: 'none' },
        copies: opts.copies || 1
      }, (ok, motivo) => resolve({ ok, error: ok ? null : motivo }));
    });
    return resultado;
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  } finally {
    if (win) _limpiar(win);
  }
});

ipcMain.handle('print-html-network', async (event, { html, opts }) => {
  let win;
  try {
    opts = opts || {};
    const host = String(opts.host || '').trim();
    const port = Number(opts.port) || 9100;
    const widthMm = Number(opts.widthMm) || 80;
    if (!host) throw new Error('No hay IP de impresora de red configurada.');
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('El puerto de la impresora no es válido.');
    if (!Number.isFinite(widthMm) || widthMm < 40 || widthMm > 120) throw new Error('El ancho del ticket configurado no es válido.');

    const widthPx = Math.round(widthMm * 96 / 25.4);
    win = await _ventanaDocumento(html, { width: widthPx, height: 900 });
    const heightPx = await win.webContents.executeJavaScript(`(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, image => image.decode().catch(() => {})));
      document.documentElement.classList.remove('in-frame');
      document.querySelectorAll('.no-print').forEach(element => element.remove());
      document.body.style.width = '${widthMm}mm';
      document.body.style.padding = '5mm';
      document.body.style.margin = '0';
      return Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
    })()`);
    const pageHeight = Math.max(100, Math.min(Number(heightPx) || 100, 16000));
    win.setContentSize(widthPx, pageHeight);
    await new Promise(resolve => setTimeout(resolve, 120));
    const image = await win.webContents.capturePage({ x: 0, y: 0, width: widthPx, height: pageHeight });
    const size = image.getSize();
    if (!size.width || !size.height) throw new Error('No se pudo renderizar el ticket.');

    const dots = widthMm <= 58 ? 384 : 576;
    const raster = _ticketRaster(image.getBitmap(), size.width, size.height, dots, {
      cutPaper: opts.cutPaper !== false,
      openCashDrawer: opts.openCashDrawer === true,
    });
    await _enviarRasterAImpresora(host, port, raster);
    console.log(`[Print] Ticket raster enviado a ${host}:${port} (${size.width}x${size.height} → ${dots} dots)`);
    return { ok: true, message: `Ticket enviado a ${host}:${port}.` };
  } catch (e) {
    console.error('[Print] Error enviando ticket raster:', e);
    return { ok: false, error: String(e && e.message || e) };
  } finally {
    if (win) _limpiar(win);
  }
});

// Exporta el mismo HTML de la vista previa a PDF y lo devuelve para adjuntarlo al correo.
ipcMain.handle('export-pdf', async (event, { html, opts }) => {
  let win;
  try {
    if (typeof html !== 'string' || html.length > 12 * 1024 * 1024) {
      throw new Error('La vista previa de la factura no es válida o supera el tamaño permitido.');
    }

    win = await _ventanaDocumento(html);
    await win.webContents.executeJavaScript(`(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, async image => {
        try {
          await image.decode();
        } catch (error) {
          console.warn('[PDF] No se pudo decodificar una imagen:', image.currentSrc || image.src, error);
          image.remove();
        }
      }));
    })()`);

    const pdf = await win.webContents.printToPDF((await _opcionesPdf(win, opts)) || {
      printBackground: true,
      landscape: !!(opts && opts.landscape),
      pageSize: _tamanoPagina(opts),
      preferCSSPageSize: true,
      margins: { marginType: 'none' }
    });
    return { ok: true, pdfBase64: pdf.toString('base64') };
  } catch (e) {
    const message = e && e.message
      ? (typeof e.message === 'string' ? e.message : JSON.stringify(e.message))
      : (typeof e === 'string' ? e : JSON.stringify(e));
    return { ok: false, error: message || 'No se pudo exportar la vista a PDF.' };
  } finally {
    if (win) _limpiar(win);
  }
});

// Genera el PDF y deja elegir dónde guardarlo
ipcMain.handle('save-pdf', async (event, { html, opts, nombre }) => {
  let win;
  try {
    opts = opts || {};
    win = await _ventanaDocumento(html);
    const pdf = await win.webContents.printToPDF((await _opcionesPdf(win, opts)) || {
      printBackground: true,
      landscape: !!opts.landscape,
      pageSize: _tamanoPagina(opts),
      preferCSSPageSize: false,
      margins: { marginType: 'none' }
    });
    const base = (nombre || 'documento').replace(/[\/:*?"<>|]+/g, '-').slice(0, 80);
    const parent = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const sel = await dialog.showSaveDialog(parent, {
      title: 'Guardar PDF',
      defaultPath: path.join(app.getPath('downloads'), `${base}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    });
    if (sel.canceled || !sel.filePath) return { ok: false, cancelado: true };
    fs.writeFileSync(sel.filePath, pdf);
    return { ok: true, ruta: sel.filePath };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  } finally {
    if (win) _limpiar(win);
  }
});

const _SCRIPT_ADJUNTAR_WHATSAPP = String.raw`
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class OrbixWaUi {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="SendMessageW")]
  static extern IntPtr SendMessageText(IntPtr h, uint message, IntPtr w, string text);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="GetWindowTextW")]
  static extern int GetWindowTextNative(IntPtr h, StringBuilder text, int length);
  public static bool SetText(IntPtr h, string text) { return h != IntPtr.Zero && SendMessageText(h, 0x000C, IntPtr.Zero, text) != IntPtr.Zero; }
  public static string ReadText(IntPtr h) {
    var text = new StringBuilder(2048); GetWindowTextNative(h, text, text.Capacity); return text.ToString();
  }
  public static void Click(int x, int y) {
    SetCursorPos(x, y); System.Threading.Thread.Sleep(80);
    mouse_event(2, 0, 0, 0, 0); mouse_event(4, 0, 0, 0, 0);
  }

  // ── Cuadro clásico "Abrir" (#32770) de WhatsApp: se maneja con mensajes de Windows ──
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr d, int id);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="SendMessageW")]
  static extern IntPtr SendMessageBuffer(IntPtr h, uint m, IntPtr w, StringBuilder l);
  // Busca una ventana #32770 visible de alguno de los procesos dados; conCampo = el cuadro "Abrir".
  public static IntPtr BuscarDialogo(int[] pids, bool conCampo) {
    IntPtr h = IntPtr.Zero;
    while ((h = FindWindowEx(IntPtr.Zero, h, "#32770", null)) != IntPtr.Zero) {
      if (!IsWindowVisible(h)) continue;
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (Array.IndexOf(pids, (int)pid) < 0) continue;
      bool tieneCampo = GetDlgItem(h, 1148) != IntPtr.Zero;
      if (tieneCampo == conCampo) return h;
    }
    return IntPtr.Zero;
  }
  // Edit dentro del ComboBoxEx32 "Nombre" (id 1148)
  public static IntPtr CampoNombre(IntPtr d) {
    IntPtr ex = GetDlgItem(d, 1148);
    if (ex == IntPtr.Zero) return IntPtr.Zero;
    IntPtr cb = FindWindowEx(ex, IntPtr.Zero, "ComboBox", null);
    IntPtr ed = FindWindowEx(cb != IntPtr.Zero ? cb : ex, IntPtr.Zero, "Edit", null);
    return ed != IntPtr.Zero ? ed : ex;
  }
  // WM_GETTEXT real (GetWindowText no lee el texto de controles de otro proceso)
  public static string LeerControl(IntPtr h) {
    var sb = new StringBuilder(2048); SendMessageBuffer(h, 0x000D, (IntPtr)sb.Capacity, sb); return sb.ToString();
  }
  public static void PulsarBoton(IntPtr d, int id) { PostMessage(d, 0x0111, (IntPtr)id, GetDlgItem(d, id)); }
}
'@
[void][OrbixWaUi]::SetProcessDPIAware()
$ruta = $env:ORBIX_PDF_WHATSAPP
if (-not (Test-Path -LiteralPath $ruta)) { 'sin-archivo'; exit 5 }

$procesos = @(Get-CimInstance Win32_Process -ErrorAction Stop)
$porId = @{}
foreach ($proceso in $procesos) { $porId[[int]$proceso.ProcessId] = $proceso }
$idsWebView = @(); $idsApp = @()
foreach ($proceso in $procesos) {
  if ($proceso.Name -ine 'msedgewebview2.exe') { continue }
  $padre = $porId[[int]$proceso.ParentProcessId]
  if ($padre -and $padre.Name -ieq 'WhatsApp.Root.exe' -and $padre.ExecutablePath -match '\\5319275A\.WhatsAppDesktop_') {
    $idsWebView += [int]$proceso.ProcessId
    $idsApp += [int]$padre.ProcessId
  }
}
if (-not $idsWebView.Count) { 'sin-webview'; exit 2 }

$appWa = Get-Process -Name 'WhatsApp.Root' -ErrorAction SilentlyContinue |
  Where-Object { $idsApp -contains $_.Id -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $appWa) { 'sin-ventana'; exit 3 }
$hVentana = [IntPtr]$appWa.MainWindowHandle
for ($i = 0; $i -lt 8; $i++) {
  if ([OrbixWaUi]::IsIconic($hVentana)) { [void][OrbixWaUi]::ShowWindow($hVentana, 9) }
  [void][OrbixWaUi]::BringWindowToTop($hVentana)
  [void][OrbixWaUi]::SetForegroundWindow($hVentana)
  Start-Sleep -Milliseconds 350
  $pidFrente = [uint32]0
  [void][OrbixWaUi]::GetWindowThreadProcessId([OrbixWaUi]::GetForegroundWindow(), [ref]$pidFrente)
  if ($idsApp -contains [int]$pidFrente) { break }
}
if (-not ($idsApp -contains [int]$pidFrente)) { 'sin-foco'; exit 4 }

$A = [System.Windows.Automation.AutomationElement]
$T = [System.Windows.Automation.TreeScope]
function BuscarEnWebView([string]$nombre, [bool]$soloBoton = $false) {
  $cond = New-Object System.Windows.Automation.PropertyCondition($A::NameProperty, $nombre)
  $ventanas = $A::RootElement.FindAll($T::Children, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($ventana in $ventanas) {
    if ($idsWebView -notcontains $ventana.Current.ProcessId) { continue }
    $elemento = $ventana.FindFirst($T::Descendants, $cond)
    if ($elemento -and (-not $soloBoton -or $elemento.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button)) { return $elemento }
  }
  return $null
}
function PulsarElemento($elemento) {
  if (-not $elemento -or $elemento.Current.IsOffscreen -or -not $elemento.Current.IsEnabled) { return $false }
  $rect = $elemento.Current.BoundingRectangle
  if ($rect.IsEmpty -or $rect.Width -le 0 -or $rect.Height -le 0) { return $false }
  [OrbixWaUi]::Click([int]($rect.X + $rect.Width / 2), [int]($rect.Y + $rect.Height / 2))
  return $true
}
function BuscarCampoNombre($dialogo) {
  foreach ($id in @('1148', '1001')) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($A::AutomationIdProperty, $id)
    $campo = $dialogo.FindFirst($T::Descendants, $cond)
    if ($campo -and $campo.Current.IsEnabled) { return $campo }
  }
  $cond = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  $ediciones = @($dialogo.FindAll($T::Descendants, $cond))
  $cond = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::ComboBox)
  $ediciones += @($dialogo.FindAll($T::Descendants, $cond))
  $limiteY = $dialogo.Current.BoundingRectangle.Y + ($dialogo.Current.BoundingRectangle.Height * 0.55)
  return $ediciones | Where-Object {
    $_.Current.IsEnabled -and -not $_.Current.IsOffscreen -and $_.Current.BoundingRectangle.Y -ge $limiteY
  } | Sort-Object { $_.Current.BoundingRectangle.Y } -Descending | Select-Object -First 1
}
function BuscarBotonAbrir($dialogo) {
  $porId = $dialogo.FindFirst($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::AutomationIdProperty, '1')))
  if ($porId -and $porId.Current.IsEnabled) { return $porId }
  $cond = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  $botones = $dialogo.FindAll($T::Descendants, $cond)
  foreach ($boton in $botones) {
    if ($boton.Current.Name -match '^(Abrir|Open)$' -and $boton.Current.IsEnabled) { return $boton }
  }
  return $null
}
function BuscarDialogoAbrir {
  $ventanas = $A::RootElement.FindAll($T::Children, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($ventana in $ventanas) {
    $nombre = $ventana.Current.Name
    $clase = $ventana.Current.ClassName
    $campo = BuscarCampoNombre $ventana
    if (-not $campo) { continue }
    $abrir = BuscarBotonAbrir $ventana
    if (-not $abrir) { continue }
    if ($nombre -match 'Abrir|Open' -or $clase -eq '#32770' -or $abrir.Current.Name -match '^(Abrir|Open)$') { return $ventana }
  }
  return $null
}
function CancelarDialogoAbrir($dialogo) {
  $cancelar = $dialogo.FindFirst($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::AutomationIdProperty, '2')))
  if (-not $cancelar) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
    $botones = $dialogo.FindAll($T::Descendants, $cond)
    foreach ($boton in $botones) { if ($boton.Current.Name -match '^(Cancelar|Cancel)$') { $cancelar = $boton; break } }
  }
  if ($cancelar) {
    try { $cancelar.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
    catch { [void](PulsarElemento $cancelar) }
  }
}

# Candado: si el chat ya tiene un adjunto esperando (vista previa abierta), no toca nada.
Start-Sleep -Milliseconds 1500
if ((BuscarEnWebView 'Quitar archivo adjunto') -or (BuscarEnWebView 'Remove attachment')) { 'adjunto-pendiente'; exit 16 }

$fin = (Get-Date).AddSeconds(30); $clip = $null
while ((Get-Date) -lt $fin -and -not $clip) {
  $clip = BuscarEnWebView 'Adjuntar' $true
  if (-not $clip) { $clip = BuscarEnWebView 'Attach' $true }
  if (-not $clip) { Start-Sleep -Milliseconds 300 }
}
if (-not $clip) { 'sin-clip'; exit 6 }
if (-not (PulsarElemento $clip)) { 'clip-sin-rect'; exit 7 }

$fin = (Get-Date).AddSeconds(8); $documento = $null
while ((Get-Date) -lt $fin -and -not $documento) {
  $documento = BuscarEnWebView 'Documento'
  if (-not $documento) { $documento = BuscarEnWebView 'Document' }
  if (-not $documento) { Start-Sleep -Milliseconds 250 }
}
if (-not $documento) { 'sin-documento'; exit 8 }
if (-not (PulsarElemento $documento)) { 'documento-sin-rect'; exit 9 }

# El cuadro "Abrir" es una ventana #32770 de WhatsApp.Root (cuelga de la ventana de WhatsApp, por eso
# no aparece entre los hijos del escritorio en UI Automation). Puede tardar varios segundos en salir.
[int[]]$pidsApp = $idsApp
$fin = (Get-Date).AddSeconds(25); $hDialogo = [IntPtr]::Zero
while ((Get-Date) -lt $fin -and $hDialogo -eq [IntPtr]::Zero) {
  $hDialogo = [OrbixWaUi]::BuscarDialogo($pidsApp, $true)
  if ($hDialogo -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 250 }
}
if ($hDialogo -eq [IntPtr]::Zero) { 'sin-dialogo'; exit 10 }
Start-Sleep -Milliseconds 500

# Escribe la ruta completa en "Nombre" (WM_SETTEXT) y comprueba lo escrito (WM_GETTEXT)
$hCampo = [OrbixWaUi]::CampoNombre($hDialogo)
if ($hCampo -eq [IntPtr]::Zero) { [OrbixWaUi]::PulsarBoton($hDialogo, 2); 'sin-campo'; exit 11 }
$rutaEstablecida = $false
for ($i = 0; $i -lt 5 -and -not $rutaEstablecida; $i++) {
  [void][OrbixWaUi]::SetText($hCampo, $ruta)
  Start-Sleep -Milliseconds 200
  $rutaEstablecida = ([OrbixWaUi]::LeerControl($hCampo) -eq $ruta)
}
if (-not $rutaEstablecida) { [OrbixWaUi]::PulsarBoton($hDialogo, 2); 'campo-sin-valor'; exit 12 }

# "Abrir" (IDOK) y espera a que se cierre el cuadro
[OrbixWaUi]::PulsarBoton($hDialogo, 1)
$fin = (Get-Date).AddSeconds(15)
while ((Get-Date) -lt $fin -and [OrbixWaUi]::IsWindow($hDialogo) -and [OrbixWaUi]::IsWindowVisible($hDialogo)) {
  # Si Windows muestra un aviso (archivo no válido, etc.), lo cierra y cancela.
  $aviso = [OrbixWaUi]::BuscarDialogo($pidsApp, $false)
  if ($aviso -ne [IntPtr]::Zero) {
    [OrbixWaUi]::PulsarBoton($aviso, 2); [OrbixWaUi]::PulsarBoton($aviso, 1)
    Start-Sleep -Milliseconds 400
    if ([OrbixWaUi]::IsWindow($hDialogo)) { [OrbixWaUi]::PulsarBoton($hDialogo, 2) }
    'aviso-abrir'; exit 13
  }
  Start-Sleep -Milliseconds 250
}
if ([OrbixWaUi]::IsWindow($hDialogo) -and [OrbixWaUi]::IsWindowVisible($hDialogo)) { [OrbixWaUi]::PulsarBoton($hDialogo, 2); 'dialogo-no-cerro'; exit 15 }
Start-Sleep -Milliseconds 1200

# Comentario del PDF: si la vista previa quedó sin texto, escribe el mensaje en el campo de
# comentario ("Escribe un mensaje"; no la caja del chat "Escribir un mensaje para ...").
# Lo pega con Ctrl+V solo si el foco quedó en ese campo; nunca presiona Enter.
$mensaje = ([string]$env:ORBIX_WA_MENSAJE).Trim()
$estadoMensaje = 'sin-mensaje'
if ($mensaje) {
  $comentario = $null
  $fin = (Get-Date).AddSeconds(6)
  while ((Get-Date) -lt $fin -and -not $comentario) {
    foreach ($ventana in $A::RootElement.FindAll($T::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
      if ($idsWebView -notcontains $ventana.Current.ProcessId) { continue }
      foreach ($e in $ventana.FindAll($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)))) {
        $n = $e.Current.Name
        if ($n -match '^(Escribe un mensaje|A.ade un comentario|Add a caption|Type a message)$' -and -not $e.Current.IsOffscreen) { $comentario = $e; break }
      }
      if ($comentario) { break }
    }
    if (-not $comentario) { Start-Sleep -Milliseconds 300 }
  }
  if ($comentario) {
    $valor = ''
    try { $valor = ([string]$comentario.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value).Trim() } catch {}
    $inicio = $mensaje.Substring(0, [Math]::Min(20, $mensaje.Length))
    if ($valor.Contains($inicio)) { $estadoMensaje = 'mensaje-ya-estaba' }
    elseif ($valor) { $estadoMensaje = 'comentario-con-otro-texto' }
    elseif (PulsarElemento $comentario) {
      Start-Sleep -Milliseconds 350
      # Chromium no siempre informa su foco interno al sistema; se confirma con el propio campo.
      $foco = $A::FocusedElement
      $pidFrente = [uint32]0
      [void][OrbixWaUi]::GetWindowThreadProcessId([OrbixWaUi]::GetForegroundWindow(), [ref]$pidFrente)
      $campoConFoco = $false
      try { $campoConFoco = [bool]$comentario.Current.HasKeyboardFocus } catch {}
      $focoEnCampo = ($foco -and $foco.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and $foco.Current.Name -eq $comentario.Current.Name)
      if ($focoEnCampo -or ($campoConFoco -and $idsApp -contains [int]$pidFrente)) {
        [System.Windows.Forms.Clipboard]::SetText($mensaje)
        [System.Windows.Forms.SendKeys]::SendWait('^v')
        Start-Sleep -Milliseconds 500
        $estadoMensaje = 'mensaje-escrito'
      } else { $estadoMensaje = "comentario-sin-foco: '$($foco.Current.Name)' $($foco.Current.ControlType.ProgrammaticName) pid=$($foco.Current.ProcessId)" }
    }
  } else { $estadoMensaje = 'sin-campo-comentario' }
}
$estadoMensaje
'adjuntado'
`;

// Abre el enlace whatsapp:// directamente en la app WhatsApp (no Beta) para que Windows
// no pregunte "Seleccione una aplicación" cuando hay varias instaladas.
const _SCRIPT_ABRIR_WHATSAPP = String.raw`
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.System.Launcher, Windows.System, ContentType = WindowsRuntime]
$null = [Windows.System.LauncherOptions, Windows.System, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*' } | Select-Object -First 1
$familia = (Get-AppxPackage -Name '5319275A.WhatsAppDesktop' | Select-Object -First 1).PackageFamilyName
$opciones = New-Object Windows.System.LauncherOptions
if ($familia) { $opciones.TargetApplicationPackageFamilyName = $familia }
$t = $asTask.MakeGenericMethod([bool]).Invoke($null, @([Windows.System.Launcher]::LaunchUriAsync([Uri]$env:ORBIX_WA_URL, $opciones)))
if ($t.Wait(15000) -and $t.Result) { 'abierto' } else { exit 4 }
`;

// Ejecuta un script de PowerShell desde un archivo temporal (un -EncodedCommand largo supera
// el límite de 32 767 caracteres de la línea de comandos de Windows).
function _powershell(script, env, timeout) {
  return new Promise(resolve => {
    const archivo = path.join(os.tmpdir(), `orbix-wa-${Date.now()}-${Math.random().toString(36).slice(2)}.ps1`);
    try {
      fs.writeFileSync(archivo, '﻿' + script, 'utf8');
    } catch (e) {
      resolve(String(e && e.message || e));
      return;
    }
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', archivo],
      { windowsHide: true, timeout, env: { ...process.env, ...env } },
      (error, stdout, stderr) => {
        fs.unlink(archivo, () => {});
        resolve(String(stdout || stderr || (error && error.message) || ''));
      });
  });
}

async function _abrirWhatsappApp(url) {
  return /abierto/.test(await _powershell(_SCRIPT_ABRIR_WHATSAPP, { ORBIX_WA_URL: url }, 25000));
}

async function _adjuntarEnWhatsapp(ruta, mensaje) {
  const salida = await _powershell(_SCRIPT_ADJUNTAR_WHATSAPP,
    { ORBIX_PDF_WHATSAPP: ruta, ORBIX_WA_MENSAJE: String(mensaje || '').slice(0, 1500) }, 90000);
  return {
    ok: /adjuntado/.test(salida),
    detalle: String(salida).trim().split(/\r?\n/).filter(Boolean).pop() || '',
  };
}

async function compartirWhatsapp({ pdfBase64, nombre, telefono, mensaje }) {
  let ruta = '';
  try {
    const numero = String(telefono || '').replace(/\D+/g, '');
    if (numero.length < 8 || numero.length > 15) {
      throw new Error('El número de WhatsApp no es válido. Incluye el código de país (ej. 591 para Bolivia).');
    }
    if (typeof pdfBase64 !== 'string' || pdfBase64.length === 0 || pdfBase64.length > 20 * 1024 * 1024) {
      throw new Error('El PDF de la factura no es válido o supera el tamaño permitido.');
    }
    if (process.platform !== 'win32') {
      throw new Error('El adjunto automático de WhatsApp solo está disponible en Windows.');
    }
    const pdf = Buffer.from(pdfBase64, 'base64');
    if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new Error('El archivo generado no es un PDF válido.');
    }

    const carpeta = path.join(app.getPath('documents'), 'Facturas WhatsApp');
    fs.mkdirSync(carpeta, { recursive: true });
    const base = String(nombre || 'factura').replace(/[\\\/:*?"<>|\x00-\x1f]+/g, '-').trim().slice(0, 80) || 'factura';
    ruta = path.join(carpeta, `${base}.pdf`);
    fs.writeFileSync(ruta, pdf);

    const consulta = `phone=${numero}&text=${encodeURIComponent(String(mensaje || '').slice(0, 1500))}`;
    if (!(await _abrirWhatsappApp(`whatsapp://send?${consulta}`))) {
      throw new Error('No se pudo abrir WhatsApp Desktop. El PDF quedó guardado en Documentos\\Facturas WhatsApp.');
    }
    const resultadoAdjunto = await _adjuntarEnWhatsapp(ruta, mensaje);
    if (!resultadoAdjunto.ok) {
      const detalle = resultadoAdjunto.detalle ? ` (${resultadoAdjunto.detalle})` : '';
      throw new Error(`WhatsApp se abrió, pero no se confirmó el adjunto${detalle}. El PDF quedó guardado en: ${ruta}`);
    }

    return { ok: true, ruta, adjuntado: true, pegado: true, abierto: 'app' };
  } catch (e) {
    if (ruta && fs.existsSync(ruta)) shell.showItemInFolder(ruta);
    return { ok: false, error: String(e && e.message || e) };
  }
}

ipcMain.handle('share-whatsapp', (event, datos) => compartirWhatsapp(datos));

// ── Documento que se está viendo (usa el CSS @media print de la propia pantalla) ──
ipcMain.handle('print-current', async (event, opts = {}) => {
  try {
    const impresoras = await event.sender.getPrintersAsync();
    const solicitada = String(opts.deviceName || '').trim();
    const impresora = solicitada ? impresoras.find(p => p.name === solicitada) : impresoras.find(p => p.isDefault);
    if (!impresora) {
      return { ok: false, error: solicitada ? `La impresora "${solicitada}" no está disponible.` : 'Windows no tiene una impresora predeterminada.' };
    }
    return await new Promise(resolve => {
      event.sender.print({
        silent: true,
        printBackground: true,
        deviceName: impresora.name,
        landscape: !!opts.landscape,
        ...(opts.formato === 'thermal' ? { usePrinterDefaultPageSize: true, margins: { marginType: 'none' } } : { pageSize: 'Letter' })
      }, (ok, motivo) => resolve({ ok, error: ok ? null : motivo }));
    });
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

ipcMain.handle('share-whatsapp-page', async (event, { nombre, telefono, mensaje, formato }) => {
  try {
    const pdf = await event.sender.printToPDF({
      printBackground: true,
      preferCSSPageSize: formato !== 'thermal',
      pageSize: formato === 'thermal' ? { width: 80 / 25.4, height: 297 / 25.4 } : 'Letter'
    });
    return await compartirWhatsapp({ pdfBase64: pdf.toString('base64'), nombre, telefono, mensaje });
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

module.exports = {
  configurarImpresion(url, ventana) { appUrl = url.replace(/\/?$/, '/'); mainWindow = ventana; }
};
