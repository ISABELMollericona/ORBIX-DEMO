"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleCheck, CircleX, Clipboard, Clock, Code, FileCode, History, Info, Pause, Play, Radio, RefreshCw, ReplyAll, Search, Send, TriangleAlert, X } from "lucide-react";
import { toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

type Branch = { id: number; nombre: string };
type InspectorRecord = {
  id: number;
  invoiceId: number;
  invoiceNumber: string | null;
  invoiceDate: string;
  customer: string | null;
  nitCi: string | null;
  amount: number;
  invoiceState: string;
  invoiceType: string;
  branchId: number | null;
  branch: string;
  cuf: string | null;
  receptionCode: string | null;
  state: string;
  generalState: string;
  sentAt: string | null;
  hasXml: boolean;
  hasResponse: boolean;
  emissionCode: number | null;
  responseSummary: string | null;
  createdAt: string;
  updatedAt: string;
};
type Filters = { buscar: string; estado: string; desde: string; hasta: string; sucursalId: string };
type InspectorData = {
  branches: Branch[];
  records: InspectorRecord[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
  summary: { total: number; pending: number; sent: number; accepted: number; rejected: number; errors: number };
  serverTime: string;
};
type MonitorCard = {
  id: number;
  id_factura: number;
  numero_factura: string | null;
  total: number | null;
  cuf_corto: string | null;
  estado_siat: string | null;
  estado_general: string | null;
  mensaje_error: string | null;
  pv: number | string | null;
  fecha_envio: string | null;
  updated_ago: number;
};
type Preview = {
  wsdl: string; metodo: string; ambiente: number; ambiente_lbl: string; nit: string; codigo_sistema: string;
  cuis: string; cufd: string | null; sucursal: string; pv: string; modalidad: number; emision: number;
  vigencia_cufd: string | null; vigencia_cuis: string | null; envelope: string; params_php: Record<string, string | number>;
};
type Detail = {
  id: number; id_factura: number; numero_factura: string | null; total: number | null; cuf: string | null;
  estado_siat: string | null; estado_general: string | null; numero_recepcion: string | null; cuis_usado: string | null;
  cufd_usado: string | null; codigo_ambiente: number | null; codigo_pv: string | null; codigo_emision: number | null;
  codigo_documento_sector: number | null; tipo_factura_documento: number | null; xml_hash: string | null;
  xml_size_gz: number | null; intentos: number | null; mensaje_error: string | null; codigo_error: string | null;
  xml_generado: string | null; respuesta_siat: unknown; fecha_generacion_cuf: string | null; fecha_envio: string | null;
  fecha_respuesta: string | null; soap_metodo: string; soap_nit: string | null; soap_codigo_sistema: string | null;
  soap_codigo_sucursal: number; soap_modalidad: number; soap_wsdl: string;
};

const emptyFilters: Filters = { buscar: "", estado: "", desde: "", hasta: "", sucursalId: "" };
const emissionLabels: Record<number, string> = { 1: "En línea", 2: "Fuera de línea", 3: "Masiva" };

function escHtml(value: unknown) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}

function colorXml(xml: string | null) {
  if (!xml) return '<span class="no-data">Sin XML guardado</span>';
  return xml
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/(&lt;\?[^?]*\?&gt;)/g, '<span class="x-decl">$1</span>')
    .replace(/(&lt;\/[\w:]+&gt;)/g, '<span class="x-tag">$1</span>')
    .replace(/(&lt;[\w:-]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)&gt;/g, (_m, tag: string, attrs: string, sc: string) => {
      const cAttrs = attrs.replace(/([\w:-]+)="([^"]*)"/g, '<span class="x-attr">$1</span>=<span class="x-val">"$2"</span>');
      return `<span class="x-tag">${tag}</span>${cAttrs}${sc}<span class="x-tag">&gt;</span>`;
    });
}

function syntaxPhp(code: string) {
  return escHtml(code)
    .replace(/(&#x27;[\w]+&#x27;)(\s*=&gt;)/g, '<span style="color:#aed581">$1</span>$2')
    .replace(/=&gt;\s*(\d+)/g, '=&gt; <span style="color:#f9a825">$1</span>')
    .replace(/=&gt;\s*(&#x27;[^&#]*&#x27;)/g, '=&gt; <span style="color:#ffcc80">$1</span>')
    .replace(/(\$\w+)/g, '<span style="color:#4fc3f7">$1</span>')
    .replace(/(\/\/[^\n]*)/g, '<span style="color:#546e7a">$1</span>');
}

function phpParams(params: Record<string, string | number> | undefined) {
  let php = "$params = [\n";
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      const isStr = typeof value === "string" && !value.startsWith("[");
      php += `    '${key}'${" ".repeat(Math.max(0, 24 - key.length))}=> ${isStr ? `'${value}'` : value},\n`;
    }
  }
  return `${php}];`;
}

function soapRow(key: string, value: unknown) {
  return `  <span class="soap-key">${key}</span> = <span class="soap-val">${escHtml(String(value))}</span>\n`;
}

const sectorLabels: Record<number, string> = { 1: "Compra-Venta", 2: "Exportaciones", 3: "Hotel", 4: "Seguros", 5: "Alojamiento", 6: "Agua", 7: "Gas", 8: "Electricidad", 9: "Telecomunicaciones", 17: "Hospital/Clínica", 24: "Nota Crédito/Débito", 35: "Bonificaciones", 47: "Ajuste Crédito/Débito" };
const tipoLabels: Record<number, string> = { 1: "Con Derecho a Crédito Fiscal", 2: "Sin Derecho a Crédito Fiscal", 3: "Documento de Ajuste" };

function renderSoap(d: Detail) {
  const sectorLabel = d.codigo_documento_sector ? (sectorLabels[d.codigo_documento_sector] || `Sector ${d.codigo_documento_sector}`) : "—";
  const tipoLabel = d.tipo_factura_documento ? (tipoLabels[d.tipo_factura_documento] || d.tipo_factura_documento) : "—";
  const ambLabel = d.codigo_ambiente === 1 ? "Producción" : d.codigo_ambiente === 2 ? "Piloto / Certificación" : (d.codigo_ambiente ?? "—");
  const emisLabel = d.codigo_emision === 1 ? "En Línea (online)" : d.codigo_emision === 2 ? "Fuera de Línea (offline)" : (d.codigo_emision ?? "—");
  const modLabel = d.soap_modalidad === 2 ? "Electrónica en Línea" : d.soap_modalidad === 1 ? "Portal WEB" : (d.soap_modalidad ?? "—");
  const xmlSizeInfo = d.xml_size_gz ? `${(d.xml_size_gz / 1024).toFixed(1)} KB comprimido en GZIP` : "(no disponible)";
  const hashShort = d.xml_hash ? `${d.xml_hash.substring(0, 32)}…` : "—";
  const isOk = d.estado_general === "completada";
  const isErr = d.estado_general === "error";
  const resultClass = isOk ? "soap-val-ok" : isErr ? "soap-val-err" : "";
  const resultTxt = isOk ? "TRANSACCION = true (ACEPTADA)" : isErr ? "TRANSACCION = false (RECHAZADA/ERROR)" : "PENDIENTE";
  return `<span class="soap-url">WSDL → ${escHtml(d.soap_wsdl || "—")}</span>\n`
    + `<span class="soap-method">${escHtml(d.soap_metodo || "recepcionFactura")}</span>(\n\n`
    + '<span class="soap-section">  ─── autenticación ───</span>\n'
    + soapRow("codigoAmbiente", `${d.codigo_ambiente} = ${ambLabel}`)
    + soapRow("codigoSistema", d.soap_codigo_sistema || "(ver config siat.codigo_sistema)")
    + soapRow("nit", d.soap_nit || "—")
    + soapRow("cuis", d.cuis_usado || "—")
    + soapRow("cufd", d.cufd_usado ? d.cufd_usado.substring(0, 50) + (d.cufd_usado.length > 50 ? "…" : "") : "—")
    + '\n<span class="soap-section">  ─── identificación ───</span>\n'
    + soapRow("codigoSucursal", d.soap_codigo_sucursal ?? 0)
    + soapRow("codigoPuntoVenta", d.codigo_pv ?? 0)
    + soapRow("codigoModalidad", `${d.soap_modalidad} = ${modLabel}`)
    + soapRow("codigoEmision", `${d.codigo_emision} = ${emisLabel}`)
    + soapRow("codigoDocumentoSector", `${d.codigo_documento_sector} = ${sectorLabel}`)
    + soapRow("tipoFacturaDocumento", d.tipo_factura_documento ? `${d.tipo_factura_documento} = ${tipoLabel}` : "—")
    + '\n<span class="soap-section">  ─── cuerpo del mensaje ───</span>\n'
    + `  <span class="soap-key">archivo</span>      = <span class="soap-val-bin">[GZIP binario — ${xmlSizeInfo}]</span>\n`
    + `  <span class="soap-key">hashArchivo</span>  = <span class="soap-val">${escHtml(hashShort)}</span>\n`
    + `  <span class="soap-key">fechaEnvio</span>   = <span class="soap-val">${escHtml(d.fecha_envio || "—")}</span>\n`
    + "\n)\n"
    + '<div class="soap-result">'
    + '<span class="soap-section">  ─── respuesta del siat ───</span>\n'
    + `  <span class="${resultClass}">${resultTxt}</span>\n`
    + (d.numero_recepcion ? `  <span class="soap-key">codigoRecepcion</span> = <span class="soap-val-ok">${escHtml(d.numero_recepcion)}</span>\n` : "")
    + (isErr && d.mensaje_error ? `  <span class="soap-key">descripcion</span>     = <span class="soap-val-err">${escHtml(d.mensaje_error)}</span>\n` : "")
    + (d.codigo_error ? `  <span class="soap-key">codigo</span>         = <span class="soap-val-err">${escHtml(d.codigo_error)}</span>\n` : "")
    + "</div>";
}

function badgeClass(state: string) {
  return state === "ERROR" ? "s-error" : `s-${state}`;
}
function generalClass(state: string) {
  return state === "error" ? "s-error" : state === "completada" ? "s-completada" : state === "procesando" ? "s-procesando" : "s-pendiente-g";
}

const insideStyles = `
.insp-page { --siat-green:#1a7a3f; --siat-blue:#1a5fa8; --siat-dark:#0d1e2c; --siat-mid:#1a2836; --siat-border:#2a3f55; }
.insp-page .insp-header { background:linear-gradient(135deg,#0d1e2c 0%,#1a3a5c 100%);color:#fff;padding:13px 18px;border-radius:10px;margin-bottom:10px; }
.insp-page .insp-header h5 { margin:0;font-size:15px;font-weight:700; }
.insp-page .insp-header small { opacity:.75;font-size:11px; }
.insp-page .btn-ref { background:#f1f5f9;color:#475569;border:1px solid #e2e8f0;border-radius:7px;padding:6px 13px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px; }
.insp-page .btn-ref:hover { background:#e2e8f0; }
.insp-page .btn-ref:disabled { opacity:.5;cursor:not-allowed; }
.insp-page .monitor-panel { background:var(--siat-mid);border:1px solid var(--siat-border);border-radius:10px;margin-bottom:10px;overflow:hidden; }
.insp-page .monitor-head { display:flex;align-items:center;gap:10px;padding:8px 14px;border-bottom:1px solid var(--siat-border);cursor:pointer;user-select:none; }
.insp-page .monitor-head span { color:#c8d8e8;font-size:12px;font-weight:700; }
.insp-page .pulse-dot { width:9px;height:9px;border-radius:50%;background:#22c55e;flex-shrink:0;box-shadow:0 0 0 0 rgba(34,197,94,.6);animation:insp-pulse 2s infinite; }
.insp-page .pulse-dot.off { background:#475569;box-shadow:none;animation:none; }
@keyframes insp-pulse { 0%{box-shadow:0 0 0 0 rgba(34,197,94,.6)}70%{box-shadow:0 0 0 7px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)} }
.insp-page .monitor-body { display:flex;gap:0;overflow-x:auto;padding:8px 12px; }
.insp-page .mon-card { flex-shrink:0;width:170px;background:rgba(255,255,255,.04);border:1px solid var(--siat-border);border-radius:7px;padding:8px 10px;margin-right:8px;cursor:pointer;transition:background .15s;position:relative;text-align:left;display:block; }
.insp-page .mon-card:hover { background:rgba(255,255,255,.09); }
.insp-page .mon-card.fresh { border-color:#22c55e44;box-shadow:0 0 8px rgba(34,197,94,.2); }
.insp-page .mc-num { font-size:11px;font-weight:800;color:#c8d8e8; }
.insp-page .mc-cuf { font-size:9px;color:#64748b;font-family:monospace;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
.insp-page .mc-st { font-size:9.5px;font-weight:700;margin-top:4px; }
.insp-page .mc-ts { font-size:9px;color:#475569;margin-top:3px; }
.insp-page .mc-new { position:absolute;top:-5px;right:6px;background:#22c55e;color:#fff;font-size:8.5px;font-weight:700;padding:1px 6px;border-radius:10px; }
.insp-page .mc-ok { color:#22c55e; } .insp-page .mc-err { color:#ef4444; } .insp-page .mc-pnd { color:#f59e0b; }
.insp-page .mc-empty { color:#475569;font-size:11px;padding:10px;font-style:italic; }
.insp-page .mon-ts { font-size:10px;color:#475569;margin-left:auto; }
.insp-page .mon-toggle { background:rgba(255,255,255,.07);color:#8899aa;border:1px solid var(--siat-border);border-radius:5px;padding:3px 10px;font-size:11px;cursor:pointer; }
.insp-page .mon-toggle.on { background:rgba(34,197,94,.15);color:#22c55e;border-color:#22c55e55; }
.insp-page .stat-row { display:flex;gap:10px;margin-bottom:10px;flex-wrap:wrap; }
.insp-page .stat-box { flex:1;min-width:100px;background:#fff;border-radius:8px;padding:9px 14px;box-shadow:0 1px 5px rgba(0,0,0,.07);border:1.5px solid #e2e8f0;text-align:center; }
.insp-page .stat-box .n { font-size:24px;font-weight:800;line-height:1.1; }
.insp-page .stat-box .l { font-size:10px;text-transform:uppercase;letter-spacing:.4px;color:#64748b; }
.insp-page .n-total { color:#1a3a5c; } .insp-page .n-env { color:#1a7a3f; } .insp-page .n-pend { color:#b45309; } .insp-page .n-err { color:#991b1b; }
.insp-page .filter-bar { display:flex;gap:8px;margin-bottom:10px;align-items:center;flex-wrap:wrap; }
.insp-page .filter-bar select, .insp-page .filter-bar input { font-size:12px;padding:6px 10px;border:1.5px solid #e2e8f0;border-radius:7px;outline:none;transition:border .2s;background:#fff; }
.insp-page .filter-bar select:focus, .insp-page .filter-bar input:focus { border-color:var(--siat-blue); }
.insp-page .filter-bar input.f-buscar { flex:1;min-width:180px; }
.insp-page .tbl-wrap { overflow:auto;border-radius:9px;border:1px solid #e2e8f0;background:#fff; }
.insp-page .tbl-insp { font-size:12px;width:100%;border-collapse:collapse; }
.insp-page .tbl-insp th { font-size:10.5px;color:#fff;font-weight:700;text-transform:uppercase;letter-spacing:.3px;background:var(--orbix-brand);padding:8px 10px;position:sticky;top:0;z-index:1;border-bottom:1.5px solid #e2e8f0;text-align:left; }
.insp-page .tbl-insp td { padding:7px 10px;vertical-align:middle;border-bottom:1px solid #f1f5f9; }
.insp-page .tbl-insp tbody tr:hover { background:#f0fdf4; }
.insp-page .badge-s { font-size:10px;padding:2px 8px;border-radius:20px;font-weight:700;display:inline-block;white-space:nowrap; }
.insp-page .s-ENVIADA, .insp-page .s-ACEPTADA, .insp-page .s-VALIDADA, .insp-page .s-completada { background:#dcfce7;color:#166534; }
.insp-page .s-PENDIENTE, .insp-page .s-procesando, .insp-page .s-pendiente-g { background:#fef3c7;color:#92400e; }
.insp-page .s-EN_PAQUETE { background:#dbeafe;color:#1e40af; }
.insp-page .s-RECHAZADA, .insp-page .s-error { background:#fee2e2;color:#991b1b; }
.insp-page .btn-ver { background:var(--siat-blue);color:#fff;border:none;padding:3px 10px;border-radius:5px;font-size:11px;font-weight:700;cursor:pointer;transition:background .15s;white-space:nowrap; }
.insp-page .btn-ver:hover { background:#155089; }
.insp-page .cuf-cell { font-family:monospace;font-size:10.5px;color:#334155;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.insp-page .err-hint { color:#991b1b;font-size:10px;margin-top:2px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.insp-page .loader-spin { width:14px;height:14px;border:2px solid #e2e8f0;border-top-color:var(--siat-green);border-radius:50%;animation:insp-spin .8s linear infinite;display:inline-block;vertical-align:middle; }
@keyframes insp-spin { to { transform:rotate(360deg) } }
.insp-page .empty-state { text-align:center;padding:36px;color:#94a3b8;font-size:13px; }
.insp-modal-overlay { position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:9999;display:flex;align-items:center;justify-content:center;padding:14px; }
.insp-modal-overlay { --siat-dark:#0d1e2c; --siat-mid:#1a2836; --siat-border:#2a3f55; }
.insp-modal-overlay .modal-box { background:var(--siat-mid);border:1px solid var(--siat-border);border-radius:12px;width:100%;max-width:980px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.6); }
.insp-modal-overlay .modal-head { padding:14px 20px;border-bottom:1px solid var(--siat-border);display:flex;align-items:center;justify-content:space-between;flex-shrink:0; }
.insp-modal-overlay .modal-head h6 { margin:0;font-size:14px;font-weight:700;color:#c8d8e8; }
.insp-modal-overlay .modal-close { background:none;border:none;color:#8899aa;font-size:20px;cursor:pointer;line-height:1;padding:0 4px; }
.insp-modal-overlay .modal-close:hover { color:#fff; }
.insp-modal-overlay .meta-row { display:flex;flex-wrap:wrap;gap:6px;padding:10px 20px;border-bottom:1px solid var(--siat-border);flex-shrink:0; }
.insp-modal-overlay .meta-pill { background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:6px;padding:4px 10px;font-size:11px;color:#c8d8e8; }
.insp-modal-overlay .meta-pill strong { color:#4a90d9; }
.insp-modal-overlay .modal-tabs { display:flex;border-bottom:1px solid var(--siat-border);flex-shrink:0;padding:0 20px;overflow-x:auto; }
.insp-modal-overlay .m-tab { padding:9px 16px;font-size:12px;font-weight:600;color:#8899aa;cursor:pointer;border:none;border-bottom:2px solid transparent;background:none;transition:all .15s;white-space:nowrap; }
.insp-modal-overlay .m-tab:hover { color:#c8d8e8; }
.insp-modal-overlay .m-tab.active { color:#4a90d9;border-bottom-color:#4a90d9; }
.insp-modal-overlay .modal-body { flex:1;overflow:auto;padding:14px 20px; }
.insp-modal-overlay .code-block, .insp-modal-overlay .soap-tree, .insp-page #insp-pv-content { text-transform:none; }
.insp-modal-overlay .code-block { background:var(--siat-dark);border-radius:8px;padding:14px 16px;font-family:'Cascadia Code','Fira Code','Courier New',monospace;font-size:11.5px;line-height:1.7;color:#c8d8e8;white-space:pre;overflow:auto;max-height:380px;border:1px solid var(--siat-border); }
.insp-page .x-tag, .insp-modal-overlay .x-tag { color:#4fc3f7; } .insp-page .x-attr, .insp-modal-overlay .x-attr { color:#aed581; } .insp-page .x-val, .insp-modal-overlay .x-val { color:#ffcc80; } .insp-page .x-decl, .insp-modal-overlay .x-decl { color:#9e9e9e; }
.insp-modal-overlay .soap-tree { background:var(--siat-dark);border-radius:8px;padding:16px 18px;font-family:'Cascadia Code','Fira Code','Courier New',monospace;font-size:12px;line-height:2;color:#c8d8e8;overflow:auto;max-height:440px;border:1px solid var(--siat-border);white-space:pre-wrap; }
.insp-modal-overlay .soap-method { color:#4fc3f7;font-weight:700;font-size:13px; }
.insp-modal-overlay .soap-url { color:#64748b;font-size:10.5px;margin-bottom:8px; }
.insp-modal-overlay .soap-key { color:#aed581; } .insp-modal-overlay .soap-val { color:#ffcc80; }
.insp-modal-overlay .soap-val-bin { color:#9e9e9e;font-style:italic; }
.insp-modal-overlay .soap-val-ok { color:#22c55e;font-weight:700; } .insp-modal-overlay .soap-val-err { color:#ef4444;font-weight:700; }
.insp-modal-overlay .soap-section { color:#9e9e9e;font-size:10px;letter-spacing:.5px;text-transform:uppercase; }
.insp-modal-overlay .soap-result { margin-top:10px;padding-top:10px;border-top:1px solid var(--siat-border); }
.insp-modal-overlay .timeline { list-style:none;padding:0;margin:0; }
.insp-modal-overlay .tl-item { display:flex;gap:14px;margin-bottom:14px;align-items:flex-start; }
.insp-modal-overlay .tl-dot { width:10px;height:10px;border-radius:50%;flex-shrink:0;margin-top:4px; }
.insp-modal-overlay .tl-ok { background:#22c55e;box-shadow:0 0 6px #22c55e66; } .insp-modal-overlay .tl-err { background:#ef4444;box-shadow:0 0 6px #ef444466; } .insp-modal-overlay .tl-gray { background:#475569; }
.insp-modal-overlay .tl-title { font-size:12px;font-weight:700;color:#c8d8e8; }
.insp-modal-overlay .tl-time { font-size:10.5px;color:#64748b;margin-top:1px; }
.insp-modal-overlay .tl-msg { font-size:11px;color:#ef4444;margin-top:3px;word-break:break-word; }
.insp-modal-overlay .btn-copy { background:rgba(255,255,255,.08);color:#c8d8e8;border:1px solid rgba(255,255,255,.12);border-radius:5px;padding:4px 10px;font-size:11px;cursor:pointer; }
.insp-modal-overlay .btn-copy:hover { background:rgba(255,255,255,.14); }
.insp-modal-overlay .no-data, .insp-page .no-data { display:block;text-align:center;padding:30px;color:#475569;font-size:13px;font-style:italic; }
`;

async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message, "success");
  } catch {
    toast("No se pudo copiar", "error");
  }
}

export default function SiatInspectorPage() {
  const touchLayout = useTouchLayout();
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [searchDraft, setSearchDraft] = useState("");
  const [page, setPage] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [data, setData] = useState<InspectorData | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");

  // Panel "Qué se envía al SIAT"
  const [envioOpen, setEnvioOpen] = useState(true);
  const [pvTab, setPvTab] = useState<1 | 2>(1);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(0);

  // Monitor en vivo
  const [monOpen, setMonOpen] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [monitor, setMonitor] = useState<MonitorCard[] | null>(null);
  const [monTs, setMonTs] = useState("— esperando —");

  // Modal de detalle
  const [modalOpen, setModalOpen] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [modalTab, setModalTab] = useState<"xml" | "soap" | "resp" | "tl">("soap");
  const lastErrorRef = useRef("");

  const query = useMemo(() => {
    const params = new URLSearchParams({ pagina: String(page) });
    for (const [key, value] of Object.entries(filters)) {
      if (value.trim()) params.set(key, value.trim());
    }
    return params.toString();
  }, [filters, page]);

  const notifyError = useCallback((message: string) => {
    if (lastErrorRef.current !== message) toast(message, "error");
    lastErrorRef.current = message;
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/siat/inspector?${query}`, { cache: "no-store" });
        const result = await response.json() as InspectorData & { error?: string };
        if (!response.ok) throw new Error(result.error || "Error al cargar");
        if (active) { setData(result); lastErrorRef.current = ""; }
      } catch (loadError) {
        if (active) {
          setData(null);
          notifyError(loadError instanceof Error ? `Error de red: ${loadError.message}` : "Error al cargar");
        }
      } finally {
        if (active) setLoadedQuery(query);
      }
    };
    void load();
    const refreshTimer = window.setInterval(() => { void load(); }, 30_000);
    return () => { active = false; window.clearInterval(refreshTimer); };
  }, [query, refreshVersion, notifyError]);

  // Búsqueda con retardo (380 ms) como CHAVIX
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => current.buscar === searchDraft ? current : { ...current, buscar: searchDraft });
      setPage(1);
    }, 380);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const response = await fetch("/api/siat/inspector/preview-envio", { cache: "no-store" });
        const result = await response.json() as Preview & { success?: boolean };
        if (!active) return;
        if (!response.ok || !result.success) { toast("Error al cargar preview", "error"); setPreviewError(true); return; }
        setPreview(result);
        setPreviewError(false);
      } catch (previewFailure) {
        if (!active) return;
        toast(`Error red: ${previewFailure instanceof Error ? previewFailure.message : ""}`, "error");
        setPreviewError(true);
      }
    };
    void run();
    return () => { active = false; };
  }, [previewVersion]);

  // Monitor en vivo: cada 6 s (10 s si falla)
  useEffect(() => {
    if (!autoRefresh) return;
    let active = true;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const response = await fetch("/api/siat/inspector/monitor", { cache: "no-store" });
        const result = await response.json() as { success?: boolean; servidor: string; facturas: MonitorCard[] };
        if (!response.ok || !result.success) return;
        if (active) {
          setMonTs(`actualizado ${result.servidor}`);
          setMonitor(result.facturas);
          timer = window.setTimeout(tick, 6000);
        }
      } catch {
        if (active) timer = window.setTimeout(tick, 10000);
      }
    };
    void tick();
    return () => { active = false; window.clearTimeout(timer); };
  }, [autoRefresh]);

  const loading = loadedQuery !== query;

  function updateFilter(key: keyof Filters, value: string) {
    const next = { ...filters, [key]: value };
    if (next.desde && next.hasta && next.desde > next.hasta) {
      toast("La fecha inicial no puede ser posterior a la fecha final.", "error");
      return;
    }
    setPage(1);
    setFilters(next);
  }

  function clearFilters(event?: FormEvent) {
    event?.preventDefault();
    setSearchDraft("");
    setFilters(emptyFilters);
    setPage(1);
  }

  async function openDetail(id: number) {
    setDetail(null);
    setModalTab("soap");
    setModalOpen(true);
    try {
      const response = await fetch(`/api/siat/inspector/factura/${id}`, { cache: "no-store" });
      const result = await response.json() as { success?: boolean; error?: string; data: Detail };
      if (!response.ok || !result.success) { toast(result.error || "Error", "error"); return; }
      setDetail(result.data);
    } catch (detailError) {
      toast(`Error: ${detailError instanceof Error ? detailError.message : ""}`, "error");
    }
  }

  // Exporta todas las páginas con los filtros aplicados, no solo la que se ve.
  async function informe() {
    const params = new URLSearchParams(query);
    const records: InspectorData["records"] = [];
    for (let current = 1, pages = 1; current <= pages && current <= 200; current += 1) {
      params.set("pagina", String(current));
      const response = await fetch(`/api/siat/inspector?${params}`, { cache: "no-store" });
      const result = await response.json() as InspectorData & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo preparar el informe.");
      records.push(...result.records);
      pages = result.pages;
    }
    return {
      title: "Monitor SIAT",
      tables: [{
        headers: ["Factura", "Fecha", "Sucursal", "Cliente", "NIT/CI", "Monto", "Estado factura", "Estado SIAT", "CUF", "Código recepción", "Tipo emisión", "Última actualización", "Respuesta"],
        rows: records.map((record) => [
          record.invoiceNumber ?? `#${record.invoiceId}`,
          record.invoiceDate,
          record.branch,
          record.customer ?? "",
          record.nitCi ?? "",
          record.amount.toFixed(2),
          record.invoiceState,
          record.state,
          record.cuf ?? "",
          record.receptionCode ?? "",
          record.emissionCode ? emissionLabels[record.emissionCode] ?? String(record.emissionCode) : "",
          record.updatedAt,
          record.responseSummary ?? "",
        ]),
      }],
    };
  }

  const summary = data?.summary;
  const totalAll = summary?.total ?? null;
  const fmt = (value: number | null | undefined) => value === null || value === undefined ? "—" : value.toLocaleString("es-BO");

  const previewCards = preview ? [
    { label: "WSDL", val: preview.wsdl, mono: true, small: true },
    { label: "Método SOAP", val: `${preview.metodo}()`, color: "#4fc3f7", sub: "Sector 1 = Compra-Venta" },
    { label: "NIT", val: preview.nit || "(sin configurar)", bold: true },
    { label: "Código Sistema", val: preview.codigo_sistema || "(sin configurar)", bold: true },
    { label: "Sucursal / PV", val: `Sucursal ${preview.sucursal} · PV ${preview.pv}` },
    { label: "Modalidad / Emisión", val: `Modalidad ${preview.modalidad} · codigoEmision ${preview.emision}` },
    { label: "CUIS activo", val: preview.cuis, mono: true, small: true, sub: preview.vigencia_cuis ? `Vigencia: ${preview.vigencia_cuis}` : "" },
    { label: "CUFD activo", val: preview.cufd || "(no disponible)", mono: true, small: true, sub: preview.vigencia_cufd ? `Vigencia: ${preview.vigencia_cufd}` : "" },
  ] : [];

  const timeline: { dot: string; title: string; time: string | null; msg: string | null }[] = [];
  if (detail) {
    if (detail.fecha_generacion_cuf) timeline.push({ dot: "tl-ok", title: "CUF generado", time: detail.fecha_generacion_cuf, msg: null });
    if (detail.fecha_envio) timeline.push({ dot: "tl-ok", title: "XML comprimido (GZIP) y enviado al SIAT", time: detail.fecha_envio, msg: null });
    if (detail.fecha_respuesta) {
      const isErr = detail.estado_general === "error" || detail.estado_siat === "RECHAZADA";
      timeline.push({ dot: isErr ? "tl-err" : "tl-ok", title: isErr ? "Respuesta SIAT — Rechazada/Error" : "Respuesta SIAT — Aceptada", time: detail.fecha_respuesta, msg: isErr ? detail.mensaje_error : null });
    }
    if (!timeline.length) timeline.push({ dot: "tl-gray", title: "Sin registros de tiempo disponibles", time: null, msg: null });
  }
  const stateColor: Record<string, string> = { ENVIADA: "#22c55e", ACEPTADA: "#22c55e", PENDIENTE: "#f59e0b", RECHAZADA: "#ef4444", VALIDADA: "#22c55e" };

  const tabs: ["xml" | "soap" | "resp" | "tl", string][] = [["xml", "XML Enviado"], ["soap", "Qué se envía al SIAT"], ["resp", "Respuesta SIAT"], ["tl", "Timeline"]];

  return (
    <div className="insp-page space-y-2.5">
      <style>{insideStyles}</style>

      <div className="insp-header flex flex-wrap items-center justify-between gap-2">
        <div>
          <h5><Radio size={15} style={{ display: "inline", marginRight: 8, verticalAlign: "-2px" }} aria-hidden="true" />Monitor de Envíos — Lo que se manda al SIAT</h5>
          <small>Ver exactamente qué datos, XML y parámetros SOAP se envían a Impuestos Nacionales por cada factura</small>
        </div>
        <button type="button" className="btn-ref" onClick={() => setRefreshVersion((value) => value + 1)}><RefreshCw size={13} /> Refrescar</button>
      </div>

      {/* QUÉ SE ENVÍA AL SIAT */}
      <div style={{ background: "linear-gradient(135deg,#060f1c 0%,#0b1e35 100%)", border: "1px solid #1e3a5f", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 18px", borderBottom: "1px solid #1e3a5f", background: "rgba(79,195,247,.06)", cursor: "pointer" }} onClick={() => setEnvioOpen((value) => !value)}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Send size={14} style={{ color: "#4fc3f7" }} aria-hidden="true" />
            <span style={{ color: "#e2f0fb", fontWeight: 800, fontSize: 13, letterSpacing: ".3px" }}>QUÉ SE ENVÍA AL SIAT — Estructura SOAP real</span>
            <span style={{ fontSize: 9.5, fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: preview ? (preview.ambiente === 1 ? "#dc2626" : "#f59e0b") : "#f59e0b", color: "#fff" }}>{preview ? preview.ambiente_lbl : previewError ? "Error" : "Cargando…"}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button type="button" onClick={(event) => { event.stopPropagation(); setPreviewVersion((value) => value + 1); }} style={{ background: "rgba(79,195,247,.15)", color: "#4fc3f7", border: "1px solid rgba(79,195,247,.3)", borderRadius: 5, padding: "3px 10px", fontSize: 11, cursor: "pointer" }}><RefreshCw size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />Refrescar</button>
            {envioOpen ? <ChevronUp size={12} style={{ color: "#475569" }} aria-hidden="true" /> : <ChevronDown size={12} style={{ color: "#475569" }} aria-hidden="true" />}
          </div>
        </div>
        {envioOpen && (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: 8, padding: "14px 18px 10px" }}>
              {!preview ? <div style={{ gridColumn: "1/-1", color: "#475569", fontSize: 12, fontStyle: "italic" }}>{previewError ? "No se pudo cargar el preview." : "Cargando valores actuales del SIAT…"}</div> : previewCards.map((card) => (
                <div key={card.label} style={{ background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.08)", borderRadius: 6, padding: "8px 12px" }}>
                  <div style={{ color: "#64748b", fontSize: 9.5, textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 4 }}>{card.label}</div>
                  <div style={{ color: card.color || "#c8d8e8", ...(card.bold ? { fontWeight: 800, fontSize: 13 } : {}), ...(card.mono ? { fontFamily: "monospace" } : {}), ...(card.small || card.mono ? { fontSize: 10, wordBreak: "break-all" as const } : {}) }}>{card.val}</div>
                  {card.sub ? <div style={{ color: "#475569", fontSize: 9, marginTop: 2 }}>{card.sub}</div> : null}
                </div>
              ))}
            </div>
            <div style={{ display: "flex", borderTop: "1px solid #1e3a5f", borderBottom: "1px solid #1e3a5f", padding: "0 18px", background: "rgba(0,0,0,.2)" }}>
              {([[1, "Envelope SOAP (XML real que se envía)"], [2, "Parámetros"]] as const).map(([n, label]) => (
                <button key={n} type="button" onClick={() => setPvTab(n)} style={pvTab === n ? { background: "rgba(79,195,247,.12)", color: "#4fc3f7", border: "none", borderBottom: "2px solid #4fc3f7", padding: "8px 14px", fontSize: 11, fontWeight: 700, cursor: "pointer" } : { background: "transparent", color: "#64748b", border: "none", borderBottom: "2px solid transparent", padding: "8px 14px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}><Code size={12} style={{ display: "inline", marginRight: 4, verticalAlign: "-2px" }} aria-hidden="true" />{label}</button>
              ))}
            </div>
            <div style={{ padding: "14px 18px" }}>
              <div style={{ color: "#64748b", fontSize: 10, marginBottom: 6 }}>{pvTab === 1 ? <><Info size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />Este es el XML exacto que se envía a Impuestos por SOAP — generado con valores reales de la BD</> : <><Info size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />Array <code style={{ color: "#aed581" }}>$params</code> que se pasa a <code style={{ color: "#4fc3f7" }}>recepcionFactura()</code></>}</div>
              <div id="insp-pv-content" style={{ background: "#060f1c", border: "1px solid #1e3a5f", borderRadius: 8, padding: 14, fontFamily: "'Cascadia Code','Fira Code','Courier New',monospace", fontSize: 11, lineHeight: 1.7, color: "#c8d8e8", overflow: "auto", whiteSpace: "pre", maxHeight: 340 }} dangerouslySetInnerHTML={{ __html: !preview ? '<span style="color:#475569;font-style:italic">Cargando…</span>' : pvTab === 1 ? colorXml(preview.envelope) : syntaxPhp(phpParams(preview.params_php)) }} />
              <button type="button" disabled={!preview} onClick={() => preview && void copyText(pvTab === 1 ? preview.envelope : phpParams(preview.params_php), "Copiado")} style={{ marginTop: 6, background: "rgba(255,255,255,.08)", color: "#c8d8e8", border: "1px solid rgba(255,255,255,.12)", borderRadius: 5, padding: "3px 10px", fontSize: 10, cursor: "pointer" }}><Clipboard size={10} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />Copiar</button>
            </div>
            <div style={{ padding: "6px 18px 12px", borderTop: "1px solid rgba(255,255,255,.04)", color: "#475569", fontSize: 10 }}>
              <Info size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />
              CUIS y CUFD se obtienen de la tabla <code style={{ color: "#94a3b8" }}>siat_config</code> (registro activo). El <code style={{ color: "#94a3b8" }}>archivo</code> = XML de la factura → comprimido con GZIP → codificado en Base64 automáticamente.
            </div>
          </div>
        )}
      </div>

      {/* MONITOR EN VIVO */}
      <div className="monitor-panel">
        <div className="monitor-head" onClick={() => setMonOpen((value) => !value)}>
          <div className={`pulse-dot${autoRefresh ? "" : " off"}`} />
          <span><Activity size={13} style={{ display: "inline", marginRight: 8, verticalAlign: "-2px" }} aria-hidden="true" />Monitor en vivo</span>
          <span className="mon-ts">{monTs}</span>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
            <button type="button" className={`mon-toggle${autoRefresh ? " on" : ""}`} onClick={(event) => { event.stopPropagation(); setAutoRefresh((value) => !value); }}>{autoRefresh ? <Play size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" /> : <Pause size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />}{autoRefresh ? "Auto" : "Pausado"}</button>
            {monOpen ? <ChevronUp size={12} style={{ color: "#475569" }} aria-hidden="true" /> : <ChevronDown size={12} style={{ color: "#475569" }} aria-hidden="true" />}
          </div>
        </div>
        {monOpen && (
          <div className="monitor-body">
            {monitor === null ? <span className="mc-empty"><span className="loader-spin" />&nbsp;Iniciando monitor…</span> : monitor.length === 0 ? <span className="mc-empty">Sin envíos registrados aún</span> : monitor.map((card) => {
              const isOk = card.estado_general === "completada";
              const isErr = card.estado_general === "error";
              const isFresh = card.updated_ago < 45;
              return (
                <button type="button" key={card.id} className={`mon-card${isFresh ? " fresh" : ""}`} onClick={() => void openDetail(card.id)} title="Clic para ver detalle">
                  {isFresh && <span className="mc-new">NUEVO</span>}
                  <div className="mc-num">Fact. #{card.numero_factura || card.id_factura}{card.total ? ` · Bs.${Number(card.total).toFixed(0)}` : ""}</div>
                  <div className="mc-cuf">{card.cuf_corto || "—"}</div>
                  <div className={`mc-st ${isOk ? "mc-ok" : isErr ? "mc-err" : "mc-pnd"}`}>{isOk ? <CircleCheck size={10} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" /> : isErr ? <CircleX size={10} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" /> : <Clock size={10} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />}{card.estado_siat || card.estado_general || "—"}</div>
                  {isErr && card.mensaje_error ? <div style={{ color: "#ef4444", fontSize: 9, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={card.mensaje_error}>{card.mensaje_error.substring(0, 35)}</div> : null}
                  <div className="mc-ts">{card.fecha_envio ? <Clock size={9} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" /> : null}{card.fecha_envio ?? ""}{card.pv !== null ? ` · PV${card.pv}` : ""}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* STATS */}
      <div className="stat-row">
        <div className="stat-box"><div className="n n-total">{fmt(totalAll)}</div><div className="l">Total</div></div>
        <div className="stat-box"><div className="n n-env">{fmt(summary?.sent)}</div><div className="l">Enviadas</div></div>
        <div className="stat-box"><div className="n n-env">{fmt(summary?.accepted)}</div><div className="l">Aceptadas</div></div>
        <div className="stat-box"><div className="n n-pend">{fmt(summary?.pending)}</div><div className="l">Pendientes</div></div>
        <div className="stat-box"><div className="n n-err">{fmt(summary?.rejected)}</div><div className="l">Rechazadas</div></div>
        <div className="stat-box"><div className="n n-err">{fmt(summary?.errors)}</div><div className="l">Con Error</div></div>
      </div>

      {/* FILTROS */}
      <div className="filter-bar">
        <select aria-label="Estado SIAT" value={filters.estado} onChange={(event) => updateFilter("estado", event.target.value)} style={{ minWidth: 160 }}>
          <option value="">Todos los estados</option>
          <option value="ENVIADA">Enviada</option>
          <option value="ACEPTADA">Aceptada</option>
          <option value="PENDIENTE">Pendiente</option>
          <option value="EN_PAQUETE">En Paquete</option>
          <option value="RECHAZADA">Rechazada</option>
          <option value="VALIDADA">Validada</option>
          <option value="ERROR">Con Error</option>
        </select>
        <input className="f-buscar" type="text" aria-label="Buscar" value={searchDraft} maxLength={100} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Buscar por CUF, N° recepción, factura o cliente…" />
        <select aria-label="Sucursal" value={filters.sucursalId} onChange={(event) => updateFilter("sucursalId", event.target.value)}>
          <option value="">Todas las asignadas</option>
          {data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
        </select>
        <input type="date" aria-label="Desde" value={filters.desde} max={filters.hasta || undefined} onChange={(event) => updateFilter("desde", event.target.value)} />
        <input type="date" aria-label="Hasta" value={filters.hasta} min={filters.desde || undefined} onChange={(event) => updateFilter("hasta", event.target.value)} />
        <span style={{ fontSize: 11, color: "#64748b", whiteSpace: "nowrap" }}>{data ? `Mostrando ${data.records.length} registros${data.total > data.records.length ? ` de ${data.total.toLocaleString("es-BO")}` : ""}` : ""}</span>
        <button type="button" className="btn-ref" onClick={() => clearFilters()}>Limpiar</button>
        <BotonesExportar informe={informe} disabled={!data?.records.length} />
      </div>

      {/* TABLA */}
      <div className="tbl-wrap gg-table-wrap">
        <table className="tbl-insp">
          <thead>
            <tr>
              <th style={{ width: 36 }}>#</th><th>CUF</th><th style={{ width: 70 }}>N° Fact.</th><th style={{ width: 85 }}>Estado SIAT</th><th style={{ width: 80 }}>Gral.</th><th style={{ width: 130 }}>Fecha Envío</th>
              <th style={{ width: 60, textAlign: "center" }}>PV</th><th style={{ width: 55, textAlign: "center" }}>Intentos</th><th style={{ width: 55, textAlign: "center" }}>XML</th><th style={{ width: 55, textAlign: "center" }}>Resp.</th><th style={{ width: 50 }} />
            </tr>
          </thead>
          <tbody>
            {loading && !data ? <tr><td colSpan={11}><div className="empty-state"><span className="loader-spin" /> Cargando…</div></td></tr>
              : (data?.records.length ?? 0) === 0 ? <tr><td colSpan={11}><div className="empty-state"><Search size={28} style={{ display: "block", margin: "0 auto 6px" }} aria-hidden="true" />Sin registros para los filtros seleccionados</div></td></tr>
              : data!.records.map((record) => (
                <tr key={record.id}>
                  <td style={{ color: "#94a3b8", fontSize: 10 }}>{record.id}</td>
                  <td>
                    <div className="cuf-cell" title={record.cuf ?? ""}>{record.cuf ? (record.cuf.length > 30 ? `${record.cuf.substring(0, 30)}…` : record.cuf) : <span style={{ color: "#94a3b8" }}>Sin CUF</span>}</div>
                    {record.responseSummary ? <div className="err-hint" title={record.responseSummary}><TriangleAlert size={10} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />{record.responseSummary.substring(0, 90)}</div> : null}
                  </td>
                  <td style={{ fontWeight: 700, color: "#334155", whiteSpace: "nowrap" }}>{record.invoiceNumber ?? record.invoiceId}</td>
                  <td><span className={`badge-s ${badgeClass(record.state)}`}>{record.state}</span></td>
                  <td><span className={`badge-s ${generalClass(record.generalState)}`}>{record.generalState}</span></td>
                  <td style={{ fontSize: 10.5, color: "#475569" }}>{record.sentAt ?? <span style={{ color: "#94a3b8" }}>—</span>}</td>
                  <td style={{ textAlign: "center" }}>—</td>
                  <td style={{ textAlign: "center", fontWeight: 700, color: "#475569" }}>—</td>
                  <td style={{ textAlign: "center", color: record.hasXml ? "#22c55e" : "#cbd5e1" }}>{record.hasXml ? <CircleCheck size={13} style={{ display: "inline" }} aria-label="Sí" /> : <CircleX size={13} style={{ display: "inline" }} aria-label="No" />}</td>
                  <td style={{ textAlign: "center", color: record.hasResponse ? "#22c55e" : "#cbd5e1" }}>{record.hasResponse ? <CircleCheck size={13} style={{ display: "inline" }} aria-label="Sí" /> : <CircleX size={13} style={{ display: "inline" }} aria-label="No" />}</td>
                  <td><button type="button" className="btn-ver" onClick={() => void openDetail(record.id)}>Ver</button></td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {touchLayout === "mobile" && (data?.records.length ?? 0) > 0 && (
        <div className="gg-card-list">
          {data!.records.map((record) => (
            <article key={record.id} className="gg-card">
              <button type="button" className="gg-card-toggle" onClick={() => void openDetail(record.id)}>
                <span className="gg-card-head">
                  <strong>{record.invoiceNumber ?? `Factura #${record.invoiceId}`}</strong>
                  <span className={`badge-s ${badgeClass(record.state)}`}>{record.state}</span>
                </span>
                <span className="gg-card-note">{record.cuf ? `${record.cuf.substring(0, 30)}…` : "Sin CUF"}</span>
                <span className="gg-card-note">{record.sentAt ?? "—"} · XML {record.hasXml ? "✔" : "✖"} · Resp. {record.hasResponse ? "✔" : "✖"}</span>
              </button>
            </article>
          ))}
        </div>
      )}
      {!loading && (data?.pages ?? 0) > 1 && (
        <div className="flex items-center justify-between">
          <button type="button" className="btn-ref" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={14} /> Anterior</button>
          <span style={{ fontSize: 11, color: "#64748b" }}>Página {data?.page ?? page} de {data?.pages ?? 1}</span>
          <button type="button" className="btn-ref" disabled={page >= (data?.pages ?? 1)} onClick={() => setPage((value) => value + 1)}>Siguiente <ChevronRight size={14} /></button>
        </div>
      )}

      {/* MODAL INSPECTOR */}
      {modalOpen && (
        <div className="insp-modal-overlay" onClick={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
          <style>{insideStyles}</style>
          <div className="modal-box" role="dialog" aria-modal="true">
            <div className="modal-head">
              <h6><FileCode size={14} style={{ display: "inline", marginRight: 8, color: "#4a90d9", verticalAlign: "-2px" }} aria-hidden="true" />{detail ?`Factura SIAT #${detail.id}${detail.numero_factura ? ` — N° ${detail.numero_factura}` : ""}` : "Detalle factura SIAT"}</h6>
              <button aria-label="Cerrar" type="button" className="modal-close" onClick={() => setModalOpen(false)}><X size={18} aria-hidden="true" /></button>
            </div>
            <div className="meta-row">
              {!detail ? <span className="no-data" style={{ padding: 0 }}>Cargando datos…</span> : <>
                <div className="meta-pill"><strong>Estado SIAT:</strong> <span style={{ color: stateColor[detail.estado_siat ?? ""] || "#8899aa", fontWeight: 700 }}>{detail.estado_siat || "—"}</span></div>
                <div className="meta-pill"><strong>Estado Gral.:</strong> {detail.estado_general || "—"}</div>
                <div className="meta-pill"><strong>Intentos:</strong> {detail.intentos ?? "—"}</div>
                {detail.numero_recepcion ? <div className="meta-pill"><strong>N° Recepción:</strong> <code style={{ color: "#4fc3f7", fontSize: 10.5 }}>{detail.numero_recepcion}</code></div> : null}
                {detail.total !== null ? <div className="meta-pill"><strong>Total:</strong> Bs. {Number(detail.total).toFixed(2)}</div> : null}
                <div className="meta-pill"><strong>Ambiente:</strong> {detail.codigo_ambiente === 2 ? "Piloto/Certif." : detail.codigo_ambiente === 1 ? "Producción" : (detail.codigo_ambiente ?? "—")}</div>
                <div className="meta-pill"><strong>PV:</strong> {detail.codigo_pv ?? "—"}</div>
                <div className="meta-pill"><strong>Sector:</strong> {detail.codigo_documento_sector ?? "—"}</div>
              </>}
            </div>
            <div className="modal-tabs" role="tablist">
              {tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={modalTab === key} className={`m-tab${modalTab === key ? " active" : ""}`} onClick={() => setModalTab(key)} style={key === "soap" ? { fontWeight: 700 } : undefined}>{key === "xml" ? <Code size={12} style={{ display: "inline", marginRight: 4, verticalAlign: "-2px" }} aria-hidden="true" /> : key === "soap" ? <Send size={12} style={{ display: "inline", marginRight: 4, color: "#4fc3f7", verticalAlign: "-2px" }} aria-hidden="true" /> : key === "resp" ? <ReplyAll size={12} style={{ display: "inline", marginRight: 4, verticalAlign: "-2px" }} aria-hidden="true" /> : <History size={12} style={{ display: "inline", marginRight: 4, verticalAlign: "-2px" }} aria-hidden="true" />}{label}</button>)}
            </div>
            <div className="modal-body">
              {modalTab === "xml" && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <span style={{ color: "#64748b", fontSize: 11 }}>{detail?.xml_generado && detail.xml_size_gz ? `Tamaño enviado al SIAT: ${(detail.xml_size_gz / 1024).toFixed(1)} KB (gzip)` : ""}</span>
                    <button type="button" className="btn-copy" onClick={() => detail?.xml_generado && void copyText(detail.xml_generado, "Copiado al portapapeles")}><Clipboard size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />Copiar XML</button>
                  </div>
                  <div className="code-block" dangerouslySetInnerHTML={{ __html: !detail ? '<span class="no-data">Cargando…</span>' : detail.xml_generado ? colorXml(detail.xml_generado) : '<span class="no-data">Sin XML almacenado para esta factura</span>' }} />
                </div>
              )}
              {modalTab === "soap" && (
                <div>
                  <div style={{ background: "#0a1628", border: "1px solid #1e3a5f", borderRadius: 7, padding: "8px 12px", marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div>
                      <div style={{ color: "#4fc3f7", fontSize: 11, fontWeight: 700 }}><Send size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />Esto es exactamente lo que se envió al SIAT</div>
                      <div style={{ color: "#475569", fontSize: 10, marginTop: 2 }}>Parámetros reales del Web Service SOAP — reconstruidos desde los datos guardados en BD</div>
                    </div>
                    <button type="button" className="btn-copy" onClick={() => detail && void copyText(renderSoap(detail).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'"), "Copiado al portapapeles")}><Clipboard size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />Copiar</button>
                  </div>
                  <div className="soap-tree" dangerouslySetInnerHTML={{ __html: detail ? renderSoap(detail) : '<span class="no-data">Cargando…</span>' }} />
                </div>
              )}
              {modalTab === "resp" && (
                <div>
                  <div style={{ textAlign: "right", marginBottom: 6 }}><button type="button" className="btn-copy" onClick={() => detail?.respuesta_siat && void copyText(typeof detail.respuesta_siat === "string" ? detail.respuesta_siat : JSON.stringify(detail.respuesta_siat, null, 2), "Copiado al portapapeles")}><Clipboard size={11} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />Copiar</button></div>
                  <div className="code-block" dangerouslySetInnerHTML={{ __html: !detail ? '<span class="no-data">Cargando…</span>' : detail.respuesta_siat ? escHtml(typeof detail.respuesta_siat === "string" ? detail.respuesta_siat : JSON.stringify(detail.respuesta_siat, null, 2)) : '<span class="no-data">Sin respuesta almacenada</span>' }} />
                </div>
              )}
              {modalTab === "tl" && (
                <ul className="timeline">
                  {timeline.map((item) => (
                    <li key={item.title} className="tl-item">
                      <div className={`tl-dot ${item.dot}`} />
                      <div>
                        <div className="tl-title">{item.title}</div>
                        {item.time ? <div className="tl-time"><Clock size={10} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />{item.time}</div> : null}
                        {item.msg ? <div className="tl-msg"><TriangleAlert size={10} style={{ display: "inline", marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />{item.msg}</div> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
