"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";

// Notas celestes de revisión: marcan las pantallas con una duda pendiente
// (ver auditoria/MODULO*.md). Flotan sobre la pantalla (no mueven el diseño).
// Para quitarlas todas: poner SHOW_REVIEW_NOTES en false.
const SHOW_REVIEW_NOTES = false;

type Note = { match: string; title: string; items: string[] };

const NOTES: Note[] = [
  { match: "/", title: "Inicio / Menú", items: [
    "HECHO: la cabecera tiene estado «Impuestos», campanita «Notificaciones SIAT» y «Todas (consolidado)» en el selector de sucursal (solo lectura) — ¿está bien?",
  ] },
  { match: "/configuraciones", title: "Configuraciones", items: [
    "HECHO: cada perfil de impresora tiene «Cortar papel» y «Abrir cajón» (se guardan; como en CHAVIX, no accionan la impresora) — ¿está bien?",
    "HECHO: «Migrar desde este dispositivo» guarda en el servidor los anchos de columna de Productos y del catálogo de Facturación — ¿está bien?",
  ] },
  { match: "/productos", title: "Catálogo", items: [
    "HECHO: sin selección, «Asignar código de impuestos» abre directo el catálogo; el aviso sale al pulsar «Asignar» — ¿está bien?",
  ] },
  { match: "/compras", title: "Compras", items: [
    "HECHO: Compra tiene la barra «Ver datos de:» y el botón «Pagar» (solo avisa, como CHAVIX) y «≡» en el panel — ¿está bien?",
    "HECHO: en Pedidos, al escribir una cantidad mayor a la existencia se rechaza, como CHAVIX. Con existencia 0 no deja subir la cantidad a mano — ¿está bien?",
    "HECHO: se permite precio 0 en una línea de compra (no cambia el costo del producto; sin probar guardando) — ¿está bien?",
    "HECHO: en Informes, «$ Pagar», «Ver pagos», «Editar» y «Exportación masiva» como CHAVIX (sin función) — ¿está bien?",
    "Falta decidir: el código de anulación va al correo del usuario; CHAVIX lo manda al correo del sistema. ¿Lo cambio?",
  ] },
  { match: "/reportes", title: "Ventas – Informe general", items: [
    "HECHO: las anuladas llevan insignia verde, como en CHAVIX — ¿está bien?",
  ] },
  { match: "/cotizaciones", title: "Cotización", items: [
    "HECHO: panel de 420 px como CHAVIX (no es 50/50 exacto) y sin la tarjeta con título — ¿está bien?",
  ] },
  { match: "/inventario/ingresos", title: "Inventario – Ingresos", items: [
    "HECHO: sin título grande y «IN…» muestra el próximo número (en CHAVIX es un texto fijo) — ¿está bien?",
  ] },
  { match: "/inventario/salidas", title: "Inventario – Salidas", items: [
    "HECHO: sin título grande; «SA» + «Auto» como CHAVIX — ¿está bien?",
  ] },
  { match: "/traspasos", title: "Inventario – Traspasos", items: [
    "HECHO: sin título grande — ¿está bien?",
  ] },
  { match: "/analisis/movimientos", title: "Análisis – Movimientos", items: [
    "HECHO: las ventas se muestran como «FACTURA», sin color, como CHAVIX — ¿está bien?",
  ] },
  { match: "/contabilidad/libro-diario", title: "Contabilidad – Libro Diario", items: [
    "HECHO: los asientos automáticos usan las cuentas fijas de CHAVIX y separan el IVA 13 %. Las cuentas (1.1.01, 1.1.05, 4.1.01…) quedaron activas y una venta de prueba (anulada) generó bien su asiento — ¿está bien?",
  ] },
  { match: "/contabilidad/libro-mayor", title: "Contabilidad – Libro Mayor", items: [
    "HECHO: se eliminó la página repetida /finanzas/libro-mayor (ahora lleva a Contabilidad → Libro Mayor) — ¿está bien?",
  ] },
  { match: "/finanzas/conciliacion-bancaria", title: "Finanzas – Conciliación", items: [
    "HECHO: Conciliación rehecha con el diseño de CHAVIX (tarjetas, filtros, tabla de 8 columnas, Importar CSV, Reconciliar); el menú no cambió — ¿está bien?",
  ] },
  { match: "/siat/inspector", title: "SIAT – Monitor de Envíos", items: [
    "HECHO: «Qué se envía al SIAT» sigue legible y el XML sin pasar a mayúsculas — ¿está bien?",
    "HECHO: se quitó «PHP / EmisionIndividualService.php» de los textos. No se agregaron campos a SiatFactura (migración grande): intentos y PV siguen en «—» — ¿está bien?",
  ] },
  { match: "/siat/homologacion", title: "SIAT – Homologación", items: [
    "HECHO: cargados los 70 códigos del seeder de CHAVIX (actividad 4772100) — ¿está bien?",
    "HECHO: botón «Sincronizar Catálogo» agregado; solo avisa que requiere integración SOAP, no llama a Impuestos — ¿está bien?",
  ] },
  { match: "/siat", title: "SIAT – Panel", items: [
    "HECHO: sin cambio. El selector de PV SIAT y el simulador de eventos quedan fuera hasta tener la integración SOAP — ¿está bien?",
  ] },
];

function pick(pathname: string): Note | null {
  if (pathname === "/") return NOTES[0];
  let best: Note | null = null;
  for (const n of NOTES) {
    if (n.match === "/") continue;
    if (pathname === n.match || pathname.startsWith(n.match + "/")) {
      if (!best || n.match.length > best.match.length) best = n;
    }
  }
  return best;
}

export function ReviewNotes() {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);
  if (!SHOW_REVIEW_NOTES) return null;
  const note = pick(pathname);
  if (!note) return null;

  return (
    <div
      data-review-note
      className="fixed bottom-3 right-3 z-[60] max-w-[min(22rem,calc(100vw-1.5rem))] print:hidden"
    >
      {open ? (
        <div className="rounded-xl border border-sky-300 bg-sky-100 p-3 text-xs text-sky-900 shadow-lg">
          <div className="mb-1 flex items-center justify-between gap-2 font-bold">
            <span>DUDA: {note.title}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded px-1.5 text-sky-700 hover:bg-sky-200"
              aria-label="Cerrar nota"
            >
              ✕
            </button>
          </div>
          <ul className="list-disc space-y-1 pl-4">
            {note.items.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-sky-700">
            Dime en el chat si está BIEN o MAL, y qué decides.
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-full border border-sky-300 bg-sky-100 px-3 py-1.5 text-xs font-bold text-sky-900 shadow-lg hover:bg-sky-200"
        >
          ℹ <span className="orbix-review-word">DUDA </span>({note.items.length})
        </button>
      )}
    </div>
  );
}
