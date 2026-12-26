/**
 * (Portada de CHAVIX a ORBIX.) Base compartida para informes y documentos en hoja CARTA (mismo formato que la factura en carta / letter.blade.php):
 * logo y datos del negocio a la izquierda, bloque de identificación a la derecha, título centrado, datos en dos columnas,
 * tabla con encabezado azul #355a93 y filas punteadas, barras azules de totales, "Son:" y pie "Impreso".
 * NUNCA lleva QR, firmas ni datos fiscales de factura (la factura fiscal usa `pieExtra` para sus leyendas y firmas).
 *
 * Uso típico (servidor):
 *   const emp = await datosEmpresaImpresion();            // de "@/lib/impresion/empresa" (servidor) o fetchEmpresaImpresion() (cliente)
 *   const html = informeCartaHtml({
 *     emp, titulo: "ORDEN DE COMPRA", identificacion: [["N°:", "000123"], ["FECHA:", "21/12/2026"]],
 *     cuerpo: [
 *       datosHtml({ izq: [["PROVEEDOR:", "ACME"]], der: [["FECHA:", "21/12/2026"]] }),
 *       tablaHtml({ columnas: [{ titulo: "Código", ancho: 14 }, { titulo: "Descripción", ancho: 56 }, { titulo: "Cant.", ancho: 10, align: "c" }, { titulo: "Total", ancho: 20, align: "r" }],
 *                   filas: [["A1", "Producto", "2", "10.00"]] }),
 *       totalesHtml([["TOTAL:", "Bs. 10.00", { grande: true }]]),
 *       sonHtml("Diez 00/100 bolivianos"),
 *     ],
 *   });
 *   return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
 *
 * El HTML se imprime con el botón "Imprimir" (o ?autoprint=1) y se puede incrustar en un iframe (clase .in-frame).
 * Todo valor de texto que se pasa a estas funciones se ESCAPA; para HTML ya armado usa { html: "..." } en las celdas.
 */

/** Datos del negocio para la cabecera (los arma lib/impresion/empresa.ts). */
export type EmpresaCarta = {
  nombre: string; nit: string; direccion: string; ciudad: string; telefono: string; sucursalNumero: string; decimales: number; footer: string;
  razonSocial: string; nombreNegocio: string; logo: string; fondoCarta: string; incluirLogo: boolean; nombresNegrita?: boolean; puntoVenta?: string;
};

/** Texto que se escapa, o { html } para HTML ya armado (confiable). */
export type Celda = string | number | null | undefined | { html: string };
export type Align = "l" | "c" | "r";

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** Número con separador de miles y decimales fijos (igual que la factura). */
export const f2 = (n: number, d = 2) => (Number.isFinite(n) ? n : 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const cel = (c: Celda) => (c && typeof c === "object" ? c.html : esc(c ?? ""));
/** Ruta de imagen guardada en configuración → URL servible (data:, http(s) o relativa a /public). */
export const imgSrc = (s: string) => (!s ? "" : /^(data:|https?:)/i.test(s) ? s : "/" + s.replace(/^public\//, "").replace(/^\/+/, ""));

/** Fecha/hora en hora de Bolivia (UTC-4) dd/mm/aaaa hh:mm[:ss]. Acepta Date, string ISO o null. */
export function fechaBo(d: Date | string | null | undefined, o: { segundos?: boolean; soloFecha?: boolean } = {}): string {
  if (!d) return "No registrada";
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return "No registrada";
  const b = new Date(dt.getTime() - 4 * 3600_000), p = (n: number) => String(n).padStart(2, "0");
  const dia = `${p(b.getUTCDate())}/${p(b.getUTCMonth() + 1)}/${b.getUTCFullYear()}`;
  if (o.soloFecha) return dia;
  return `${dia} ${p(b.getUTCHours())}:${p(b.getUTCMinutes())}${o.segundos === false ? "" : ":" + p(b.getUTCSeconds())}`;
}

/** Fecha sin hora (vencimientos, fechas de calendario) dd/mm/aaaa, leída en UTC para que no retroceda un día. */
export function fechaCalendario(d: Date | string | null | undefined): string {
  if (!d) return "";
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(dt.getUTCDate())}/${p(dt.getUTCMonth() + 1)}/${dt.getUTCFullYear()}`;
}

/** CSS completo (idéntico al de la factura en carta, sin QR/firmas). `horizontal` = hoja carta apaisada. */
export function cssInformeCarta(horizontal = false) {
  const W = horizontal ? "279.4mm" : "215.9mm", H = horizontal ? "215.9mm" : "279.4mm", HP = horizontal ? "190mm" : "257mm";
  return `*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;font-size:10px;background:#d6d6d6;color:#111}
@page{size:${horizontal ? "11in 8.5in" : "8.5in 11in"};margin:12mm 15mm 10mm}
.page{background:#fff;width:${W};min-height:${H};margin:16px auto;padding:12mm 15mm 10mm;box-shadow:0 2px 16px rgba(0,0,0,.25);position:relative;display:flex;flex-direction:column}
.page>.body{flex:1}
.products-watermark{position:absolute;z-index:0;left:50%;top:0;width:145mm;max-height:82mm;object-fit:contain;opacity:.24;transform:translateX(-50%);pointer-events:none}
.document-title{margin:8px 0 10px;font-size:16px;font-weight:700;text-align:center;text-transform:uppercase}
.document-subtitle{margin:-6px 0 8px;font-size:9px;text-align:center}
.doc-header{display:flex;justify-content:space-between;align-items:flex-start;gap:22px;margin-bottom:12px}
.header-left{flex:1;display:flex;gap:12px;align-items:flex-start}.header-logo img{max-height:62px;max-width:72px;object-fit:contain}
.company-name{font-size:10px;font-weight:700;text-transform:uppercase;margin-bottom:1px}.company-meta{font-size:8px;line-height:1.35}.company-meta strong{font-weight:400}
.header-right{width:205px;padding-top:1px;flex-shrink:0}.header-right>div{display:grid;grid-template-columns:90px 1fr;gap:5px;margin-bottom:4px;font-size:8px;line-height:1.25}.header-right strong{font-weight:700}.header-right span{overflow-wrap:anywhere}
.stamp-anulada{position:absolute;z-index:2;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-28deg);color:rgba(192,57,43,.38);font-size:20mm;font-weight:900;letter-spacing:2mm;white-space:nowrap;pointer-events:none}
.products-table-wrap{position:relative;margin-bottom:8px}
.buyer-row{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:10px 0 24px;font-size:8px;line-height:1.65}.buyer-row.compacto{margin-bottom:12px}
.buyer-row span.v{overflow-wrap:anywhere}
.section-title{margin:10px 0 4px;font-size:9px;font-weight:700;text-transform:uppercase;color:#355a93}
.products-table{position:relative;z-index:1;width:100%;border-collapse:collapse;margin-bottom:8px;font-size:8px;table-layout:fixed}
.products-table thead{display:table-header-group}
.products-table thead th{background:#355a93!important;color:#fff!important;padding:4px 5px;text-align:center;font-weight:700;font-size:7.5px;text-transform:uppercase;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.products-table thead th.r{text-align:right}.products-table thead th.l{text-align:left}
.products-table tbody td{padding:2px 4px;border-bottom:1px dotted #222;vertical-align:top;overflow-wrap:anywhere}.products-table tbody tr{page-break-inside:avoid;break-inside:avoid}
.products-table tfoot td{padding:3px 4px;font-weight:700;border-top:1px solid #355a93;border-bottom:0}
.r{text-align:right}.c{text-align:center}.l{text-align:left}
.prod-code{font-size:7.5px}.prod-extra{font-size:7px;color:#555;margin-top:1px}.prod-desc{font-size:8px}
.totals-wrap{position:relative;z-index:1;display:flex;justify-content:flex-end;margin-bottom:8px;page-break-inside:avoid;break-inside:avoid}.totals-box{min-width:165px}
.t-row{display:flex;justify-content:space-between;gap:12px;padding:4px 8px;font-size:8px;margin-bottom:3px;background:#355a93;color:#fff;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.t-row.total{font-size:9px;padding:5px 8px}.letras-row{font-size:8px;color:#444;font-style:italic;margin-bottom:6px}.letras-row strong{color:#355a93;font-style:normal}
.nota-texto{font-size:8px;line-height:1.5;margin:4px 0 8px;overflow-wrap:anywhere}
.footer-block{margin-top:24px;page-break-inside:avoid}
.legal-box{margin-bottom:10px}.leyenda-text{font-size:7px;font-style:italic;text-align:center;margin-bottom:3px}.modalidad-text{font-size:6.5px;font-style:italic;text-align:center}
.bottom-row{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin-bottom:8px}.signatures{display:flex;gap:30px;flex:1}.sig-box{flex:1;text-align:center;font-size:7px;color:#555}.sig-line{border-top:1px solid #999;margin-top:22px;margin-bottom:3px}.sig-label{font-weight:700;color:#355a93}
.aviso-box{border:3px solid #b91c1c;color:#b91c1c;text-align:center;padding:6px;margin:6px 0;font-weight:bold;font-size:11px}.nit-invalido{display:inline-block;margin-left:4px;padding:0 3px;border:1px solid #000;font-size:7.5px;font-weight:700;text-transform:uppercase;white-space:nowrap}
.page-footer{border-top:1px solid #dee2e6;padding-top:3px;display:flex;justify-content:space-between;gap:12px;font-size:6px;color:#777}
.no-print{padding:10px 16px;display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;background:#355a93}.no-print button{padding:7px 20px;border:0;border-radius:4px;cursor:pointer;font-weight:700;font-size:12px;background:#27ae60;color:#fff}
@media print{body{background:#fff}.no-print{display:none!important}.page{box-shadow:none;width:auto;min-height:${HP};margin:0;padding:0}}
.in-frame .no-print{display:none!important}.in-frame body{padding:0}`;
}

export type FilaDato = [etiqueta: string, valor: Celda];

/** Cabecera: logo + datos del negocio (izquierda) y bloque de identificación (derecha, filas etiqueta/valor). */
export function cabeceraHtml(o: { emp: EmpresaCarta; identificacion?: FilaDato[]; mostrarNit?: boolean; lineasNegocio?: string[]; puntoVenta?: number | string | null; sinNumeroSucursal?: boolean }): string {
  const { emp } = o;
  const logo = emp.incluirLogo ? imgSrc(emp.logo) : "";
  const sucursal = emp.sucursalNumero === "0" ? "Casa Matriz" : "Sucursal " + emp.sucursalNumero;
  const pv = o.puntoVenta != null ? ` · Punto de Venta ${esc(o.puntoVenta)}` : "";
  const meta = o.lineasNegocio ?? [];
  const ident: FilaDato[] = [...(o.mostrarNit === false ? [] : ([["NIT:", emp.nit]] as FilaDato[])), ...(o.identificacion ?? [])];
  return `<div class="doc-header"><div class="header-left">${logo ? `<div class="header-logo"><img src="${esc(logo)}" alt="Logo" onerror="this.parentNode.remove()"></div>` : ""}<div class="company-meta"><div class="company-name">${esc(emp.razonSocial)}</div>${emp.nombreNegocio && emp.nombreNegocio !== emp.razonSocial ? `<div class="company-name">${esc(emp.nombreNegocio)}</div>` : ""}<div><strong>${esc(sucursal)}</strong></div>${o.sinNumeroSucursal ? "" : `<div>Sucursal No. ${esc(emp.sucursalNumero)}${pv}</div>`}${emp.direccion ? `<div>${esc(emp.direccion)}</div>` : ""}${emp.ciudad ? `<div>${esc(emp.ciudad)}, Bolivia</div>` : ""}${emp.telefono ? `<div>Celular: ${esc(emp.telefono)}</div>` : ""}${meta.map((l) => `<div>${esc(l)}</div>`).join("")}</div></div>
<div class="header-right">${ident.map(([l, v]) => `<div><strong>${esc(l)}</strong><span>${cel(v)}</span></div>`).join("")}</div></div>`;
}

/** Título centrado en mayúsculas, con subtítulo opcional (p. ej. periodo o estado). */
export function tituloHtml(titulo: string, subtitulo?: string) {
  return `<div class="document-title">${esc(titulo)}</div>${subtitulo ? `<div class="document-subtitle">${esc(subtitulo)}</div>` : ""}`;
}

/** Datos en dos columnas (etiqueta en negrita + valor). Omite filas con valor vacío si `omitirVacios`. */
export function datosHtml(o: { izq?: FilaDato[]; der?: FilaDato[]; compacto?: boolean; omitirVacios?: boolean }) {
  const col = (filas: FilaDato[] = []) => `<div>${filas.filter(([, v]) => !o.omitirVacios || (v !== "" && v != null)).map(([l, v]) => `<div><strong>${esc(l)}</strong> <span class="v">${cel(v)}</span></div>`).join("")}</div>`;
  return `<div class="buyer-row${o.compacto ? " compacto" : ""}">${col(o.izq)}${col(o.der)}</div>`;
}

export type ColumnaTabla = { titulo: string; /** % del ancho (la suma debería dar 100) */ ancho: number; align?: Align };
export type OpcionesTabla = {
  columnas: ColumnaTabla[];
  /** Cada fila: una celda por columna. Una celda puede ser texto, número o { html } (p. ej. descripción con líneas extra). */
  filas: Celda[][];
  /** Fila de totales al pie de la tabla (celdas por columna; "" para vacías). */
  pie?: Celda[];
  /** Mensaje cuando no hay filas. */
  vacio?: string;
  /** Marca de agua (logo/fondo del negocio) y sello (p. ej. "ANULADO") sobre la tabla. */
  marcaAgua?: string; sello?: string;
};

/** Texto secundario pequeño bajo una descripción (lote, vencimiento, unidad…). Úsalo dentro de { html }. */
export const extraHtml = (t: string) => `<div class="prod-extra">${esc(t)}</div>`;

/** Tabla con encabezado azul #355a93 (se repite en cada hoja), filas punteadas que no se cortan entre páginas. */
export function tablaHtml(o: OpcionesTabla): string {
  const al = (a?: Align) => (a === "r" ? "r" : a === "c" ? "c" : a === "l" ? "l" : "");
  const th = o.columnas.map((c) => `<th class="${al(c.align === "r" ? "r" : c.align === "l" ? "l" : undefined)}" style="width:${c.ancho}%">${esc(c.titulo)}</th>`).join("");
  const fila = (f: Celda[], tag: "td" = "td") => `<tr>${o.columnas.map((c, i) => `<${tag}${c.align ? ` class="${al(c.align)}"` : ""}>${cel(f[i])}</${tag}>`).join("")}</tr>`;
  const cuerpo = o.filas.length ? o.filas.map((f) => fila(f)).join("") : `<tr><td colspan="${o.columnas.length}" class="c">${esc(o.vacio ?? "Sin registros")}</td></tr>`;
  const marca = o.marcaAgua ? imgSrc(o.marcaAgua) : "";
  return `<div class="products-table-wrap">${marca ? `<img class="products-watermark" src="${esc(marca)}" alt="" aria-hidden="true">` : ""}${o.sello ? `<div class="stamp-anulada">${esc(o.sello)}</div>` : ""}
<table class="products-table"><thead><tr>${th}</tr></thead><tbody>${cuerpo}</tbody>${o.pie ? `<tfoot>${fila(o.pie)}</tfoot>` : ""}</table></div>`;
}

/** Barras azules de totales alineadas a la derecha. `grande` = fila TOTAL más alta. */
export function totalesHtml(filas: [etiqueta: string, valor: string, opts?: { grande?: boolean }][]) {
  if (!filas.length) return "";
  return `<div class="totals-wrap"><div class="totals-box">${filas.map(([l, v, op]) => `<div class="t-row${op?.grande ? " total" : ""}"><span>${esc(l)}</span><span>${esc(v)}</span></div>`).join("")}</div></div>`;
}

/** "Son: …" (importe en letras). */
export const sonHtml = (letras: string) => `<div class="letras-row"><strong>Son:</strong> ${esc(letras)}</div>`;
/** Subtítulo de sección dentro del cuerpo (p. ej. "Pagos", "Observaciones"). */
export const seccionHtml = (t: string) => `<div class="section-title">${esc(t)}</div>`;
/** Párrafo de texto libre (observaciones, notas). Respeta saltos de línea. */
export const notaHtml = (t: string, etiqueta?: string) => `<div class="nota-texto">${etiqueta ? `<strong>${esc(etiqueta)}</strong> ` : ""}${esc(t).replace(/\n/g, "<br>")}</div>`;

export type OpcionesInforme = {
  emp: EmpresaCarta;
  /** Título centrado, p. ej. "NOTA DE VENTA". También va en <title> salvo que se indique `tituloVentana`. */
  titulo: string; subtitulo?: string; tituloVentana?: string;
  /** Filas del bloque derecho (debajo del NIT del negocio): p. ej. [["NOTA DE VENTA N°:", "0000123"]]. */
  identificacion?: FilaDato[]; mostrarNit?: boolean; lineasNegocio?: string[]; puntoVenta?: number | string | null; sinNumeroSucursal?: boolean;
  /** Fragmentos HTML del cuerpo, en orden (datosHtml, tablaHtml, totalesHtml, sonHtml, …). */
  cuerpo: string[];
  /** Texto del pie izquierdo; por defecto el pie configurado del negocio (emp.footer). El derecho siempre es "Impreso: fecha". */
  pie?: string;
  horizontal?: boolean;
  /** HTML sobre el pie (leyendas fiscales, firmas…). Solo lo usa la factura. */
  pieExtra?: string;
  /** Si es false no se muestra el botón Imprimir (p. ej. dentro de un iframe ya lo oculta solo). */
  botonImprimir?: boolean;
  /** HTML extra dentro de la barra superior no imprimible (p. ej. un enlace "Volver"). */
  barraExtra?: string;
};

/** Documento HTML completo en hoja carta (con botón Imprimir, autoprint con ?autoprint=1 y ajuste de zoom en pantallas chicas). */
export function informeCartaHtml(o: OpcionesInforme): string {
  const { emp } = o;
  const pie = o.pie ?? emp.footer ?? "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.tituloVentana ?? o.titulo)}</title><style>${cssInformeCarta(o.horizontal)}</style></head><body>
<div class="page"><div class="body">
${cabeceraHtml({ emp, identificacion: o.identificacion, mostrarNit: o.mostrarNit, lineasNegocio: o.lineasNegocio, puntoVenta: o.puntoVenta, sinNumeroSucursal: o.sinNumeroSucursal })}
${tituloHtml(o.titulo, o.subtitulo)}
${o.cuerpo.join("\n")}
</div>
<div class="footer-block">${o.pieExtra ?? ""}<div class="page-footer"><span>${pie ? esc(pie).replace(/\n/g, "<br>") : ""}</span><span>Impreso: ${fechaBo(new Date())}</span></div></div></div>
<div class="no-print">${o.barraExtra ?? ""}${o.botonImprimir === false ? "" : '<button onclick="window.print()">Imprimir</button>'}</div><script>if(window.self!==window.top)document.documentElement.classList.add('in-frame');
function aj(){var d=document.documentElement;d.style.zoom='';if(document.visibilityState==='hidden')return;var c=d.clientWidth-18,w=Math.max(d.scrollWidth,document.body.scrollWidth);if(w>c)d.style.zoom=(c/w).toFixed(4);for(var i=0;i<5;i++){var z=parseFloat(d.style.zoom)||1;if(d.scrollWidth<=d.clientWidth+1)break;d.style.zoom=(z*(d.clientWidth-2)/d.scrollWidth).toFixed(4)}}
addEventListener('load',function(){aj();setTimeout(aj,400)});addEventListener('resize',aj);addEventListener('beforeprint',function(){document.documentElement.style.zoom=''});addEventListener('afterprint',aj);
if(new URLSearchParams(location.search).get('autoprint')==='1')setTimeout(()=>window.print(),600)</script></body></html>`;
}
