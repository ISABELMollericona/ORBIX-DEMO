"use client";

import { useState, type ChangeEvent } from "react";
import { X } from "lucide-react";

type ImportRow = {
  tipoDocumento: string;
  nitCi: string;
  complemento: string;
  nombre: string;
  telefono: string;
  correo: string;
};

function splitLine(line: string, separator: string) {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (const character of line) {
    if (character === '"') quoted = !quoted;
    else if (character === separator && !quoted) {
      cells.push(current.trim());
      current = "";
    } else current += character;
  }
  cells.push(current.trim());
  return cells;
}

// Misma detección de columnas que CHAVIX: por encabezado o, al pegar sin él, NIT/CI, Nombre, Teléfono, Correo.
function parseRows(text: string, requireHeader: boolean): ImportRow[] {
  const lines = text.split(/\r?\n|\r/).filter((line) => line.trim());
  if (!lines.length) return [];
  const separator = text.includes("\t") ? "\t" : ",";
  const rows = lines.map((line) => splitLine(line, separator));
  const first = rows[0].join(" ").toLowerCase();
  const hasHeader = requireHeader || /nit|nombre|telefono|correo|tipo/.test(first);
  const headers = hasHeader ? rows[0].map((header) => header.toLowerCase()) : null;
  const find = (names: string[], fallback: number) =>
    headers ? headers.findIndex((header) => names.includes(header)) : fallback;
  const nit = find(["nit", "nit_ci", "documento", "ci"], 0);
  const name = find(["nombre", "name", "razon_social", "cliente"], 1);
  const phone = find(["telefono", "phone", "tel", "celular"], 2);
  const email = find(["correo", "email", "correo_electronico"], 3);
  const type = find(["tipo", "tipo_documento", "tipo_doc"], -1);
  const complement = find(["complemento", "comp"], -1);

  return (hasHeader ? rows.slice(1) : rows)
    .map((row) => ({
      tipoDocumento: (row[type] || "NIT").toUpperCase(),
      nitCi: row[nit] ?? "",
      complemento: row[complement] ?? "",
      nombre: row[name] ?? "",
      telefono: row[phone] ?? "",
      correo: row[email] ?? "",
    }))
    .filter((row) => row.nitCi || row.nombre);
}

export function CustomerImportDialog({
  source,
  onClose,
  onImported,
}: {
  source: "excel" | "bd";
  onClose: () => void;
  onImported: () => void;
}) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [message, setMessage] = useState("");
  const [importing, setImporting] = useState(false);

  function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    void file.text().then((content) => {
      const parsed = parseRows(content.replace(/^﻿/, ""), true);
      setRows(parsed);
      setMessage(parsed.length ? "" : "El archivo no contiene datos suficientes.");
    });
  }

  function preview() {
    if (!text.trim()) {
      setMessage("Pega datos primero.");
      return;
    }
    setRows(parseRows(text.trim(), false));
    setMessage("");
  }

  async function runImport() {
    if (!rows.length) {
      setMessage("No hay datos para importar.");
      return;
    }
    setImporting(true);
    let saved = 0;
    let failed = 0;
    for (const [index, row] of rows.entries()) {
      setMessage(`Importando ${index + 1}/${rows.length}...`);
      const response = await fetch("/api/clientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(row),
      }).catch(() => null);
      if (response?.ok) saved += 1;
      else failed += 1;
    }
    setMessage(`${saved} importados${failed ? ` · ${failed} errores` : ""}`);
    setRows([]);
    setImporting(false);
    onImported();
  }

  return (
    <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-3" role="dialog" aria-modal="true" aria-labelledby="import-title">
      <div className="orbix-modal gb-import orbix-modal-scroll max-h-[90vh] w-full max-w-2xl space-y-3 overflow-auto rounded-xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="import-title" className="text-base font-semibold text-slate-900">
            {source === "excel" ? "Importar desde Excel / CSV" : "Importar desde Base de Datos"}
          </h2>
          <button type="button" aria-label="Cerrar" disabled={importing} onClick={onClose} className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X size={16} /></button>
        </div>
        {source === "excel" ? (
          <>
            <p className="text-xs leading-5 text-slate-600">
              El archivo CSV debe tener columnas: <strong>nit_ci, nombre, telefono, correo</strong> (en cualquier orden, con encabezado). Se detectan automáticamente. Filas sin NIT ni nombre se omiten.
            </p>
            <input type="file" accept=".csv,.txt" aria-label="Archivo CSV" onChange={readFile} className="block w-full text-xs" />
          </>
        ) : (
          <>
            <p className="text-xs leading-5 text-slate-600">
              Copia y pega datos directamente desde tu base de datos o planilla. Columnas esperadas en orden: <strong>NIT/CI, Nombre, Teléfono, Correo</strong>. También se detectan encabezados automáticamente si están presentes.
            </p>
            <textarea rows={5} value={text} onChange={(event) => setText(event.target.value)} aria-label="Datos para importar" placeholder="Pega aquí los datos (separados por tabulaciones o comas)..." className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs" />
            <button type="button" onClick={preview} className="h-8 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Previsualizar</button>
          </>
        )}
        {rows.length > 0 && (
          <>
            <p className="text-xs text-slate-600">Total detectado: <strong>{rows.length} cliente(s)</strong></p>
            <div className="max-h-56 overflow-auto rounded border border-slate-200">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>{["Tipo Doc.", "NIT/CI", "Nombre", "Teléfono", "Correo"].map((title) => <th key={title} className="px-2 py-1">{title}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={index} className="border-t border-slate-100">
                      <td className="px-2 py-1">{row.tipoDocumento}</td>
                      <td className="px-2 py-1">{row.nitCi}</td>
                      <td className="px-2 py-1">{row.nombre}</td>
                      <td className="px-2 py-1">{row.telefono}</td>
                      <td className="px-2 py-1">{row.correo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {message && <p role="status" className="text-xs font-medium text-slate-700">{message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={importing} onClick={onClose} className="h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-700">Cancelar</button>
          <button type="button" disabled={importing || !rows.length} onClick={() => void runImport()} className="h-9 rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white disabled:opacity-50">Importar</button>
        </div>
      </div>
    </div>
  );
}
