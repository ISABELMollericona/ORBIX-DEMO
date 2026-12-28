import ExcelJS from "exceljs";

export type Tabla = { titulo?: string; headers: string[]; rows: Array<Array<string | number>> };

// Los importes llegan ya escritos ("12.50", "1,234.50", "Bs 12.50"): en Excel deben ser números para poder sumarlos.
// Solo se convierten los que tienen 2 decimales, así códigos, NIT y códigos de barras siguen siendo texto.
const money = /^(?:Bs\.?\s*)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})$/;

function addTable(sheet: ExcelJS.Worksheet, table: Tabla) {
  if (table.titulo) sheet.addRow([table.titulo]).font = { bold: true, size: 12 };
  const header = sheet.addRow(table.headers);
  header.font = { bold: true };
  header.alignment = { vertical: "middle", wrapText: true };
  for (const values of table.rows) {
    const row = sheet.addRow(values);
    values.forEach((value, index) => {
      const found = typeof value === "string" ? money.exec(value) : null;
      if (!found) return;
      const cell = row.getCell(index + 1);
      cell.value = Number(found[1].replaceAll(",", ""));
      cell.numFmt = "#,##0.00";
    });
  }
}

/** Libro de Excel con una o varias tablas en la misma hoja; el ancho de cada columna sigue a su contenido. */
export async function exportXlsxTables(tables: Tabla[], fileName: string, sheetName: string, notes: Array<[string, string]> = []) {
  const workbook = new ExcelJS.Workbook();
  // Excel no admite estos caracteres en el nombre de la hoja.
  const sheet = workbook.addWorksheet(sheetName.replace(/[\\/?*:[\]]/g, "-").slice(0, 31) || "Informe");
  tables.forEach((table, index) => {
    if (index) sheet.addRow([]);
    addTable(sheet, table);
  });
  if (notes.length) {
    sheet.addRow([]);
    for (const [label, value] of notes) sheet.addRow([label, value]).getCell(1).font = { bold: true };
  }
  const columns = Math.max(...tables.map((table) => table.headers.length));
  for (let index = 0; index < columns; index += 1) {
    const longest = tables.reduce((max, table) => table.rows.reduce((value, row) => Math.max(value, String(row[index] ?? "").length), Math.max(max, (table.headers[index] ?? "").length)), 0);
    const column = sheet.getColumn(index + 1);
    column.width = Math.min(Math.max(longest + 3, 11), 60);
    if (longest + 3 > 60) column.alignment = { wrapText: true, vertical: "top" };
  }
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileName.replace(/[\\/:*?"<>|]/g, "-")}.xlsx`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Equivale a exportarXLSX de CHAVIX: la primera fila son los encabezados.
export function exportXlsx(rows: Array<Array<string | number>>, fileName: string, sheetName: string) {
  return exportXlsxTables([{ headers: rows[0].map(String), rows: rows.slice(1) }], fileName, sheetName);
}
