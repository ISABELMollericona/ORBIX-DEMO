"use client";

import { useEffect, useRef, useState } from "react";
import { Banknote, QrCode, X } from "lucide-react";
import { currentTouchLayout } from "@/lib/use-touch-layout";
import { leerCatalogo, pedir, type Customer } from "@/lib/offline/ventas-catalogo";

// Réplica del modal "Método de pago" de CHAVIX.
const documentTypes = ["CI", "CEX", "PAS", "OD", "NIT"] as const;

export type PaymentResult = {
  customerId: number | null;
  /** Nombre escrito sin CI: se guarda en la venta aunque no se registre al cliente. */
  customerName: string;
  customerDocument: string;
  documentType: string;
  cash: number;
  qr: number;
  /** Importes escritos en dólares (ya sumados en Bs dentro de cash y qr). */
  cashUsd: number;
  qrUsd: number;
};

const amount = (value: string) => Number(value.replace(",", ".")) || 0;
const round = (value: number) => Math.round(value * 100) / 100;

export function PaymentDialog({
  total,
  exchangeRate,
  selling,
  error,
  initialDocument = "",
  initialName = "",
  onCancel,
  onConfirm,
}: {
  total: number;
  exchangeRate: number;
  selling: boolean;
  error: string;
  initialDocument?: string;
  initialName?: string;
  onCancel: () => void;
  onConfirm: (payment: PaymentResult) => void;
}) {
  const [documentType, setDocumentType] = useState<(typeof documentTypes)[number]>("CI");
  const [documentNumber, setDocumentNumber] = useState(initialDocument);
  const [complement, setComplement] = useState("");
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [cashBs, setCashBs] = useState("0.00");
  const [cashUsd, setCashUsd] = useState("0.00");
  const [qrBs, setQrBs] = useState("0.00");
  const [qrUsd, setQrUsd] = useState("0.00");
  const documentInput = useRef<HTMLInputElement>(null);

  const cash = round(amount(cashBs) + amount(cashUsd) * exchangeRate);
  const qr = round(amount(qrBs) + amount(qrUsd) * exchangeRate);
  const change = Math.max(0, round(cash + qr - total));

  useEffect(() => {
    // En pantallas táctiles no se enfoca solo: el teclado taparía el total.
    if (currentTouchLayout() === "desktop") documentInput.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "F6") {
        event.preventDefault();
        documentInput.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Si ya llega un CI (desde una cotización), se buscan sus datos registrados al abrir.
  useEffect(() => {
    if (initialDocument) void lookup();
    // Solo al abrir la ventana.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetCustomer() {
    setCustomer(null);
    setIsNew(false);
    setName("");
    setEmail("");
    setComplement("");
  }

  // Los datos registrados se muestran tal cual, para que se vea lo que quedará en la venta.
  function showCustomer(found: Customer) {
    setCustomer(found);
    setIsNew(false);
    setDocumentType(documentTypes.find((type) => type === found.tipoDocumento) ?? "CI");
    setComplement(found.complemento ?? "");
    setName(found.nombre);
    setEmail(found.correo ?? "");
  }

  async function findCustomer() {
    const number = documentNumber.trim();
    if (!number) return null;
    const response = await pedir(`/api/clientes?column=nitCi&q=${encodeURIComponent(number)}`);
    let result: { error?: string; customers?: Customer[] };
    if (response) {
      result = (await response.json()) as typeof result;
      if (!response.ok) throw new Error(result.error || "No se pudieron buscar clientes.");
    } else {
      result = { customers: (await leerCatalogo())?.customers ?? [] };
    }
    return result.customers?.find((item) => item.nitCi?.toLowerCase() === number.toLowerCase()) ?? null;
  }

  async function lookup() {
    setLocalError("");
    setBusy(true);
    try {
      const found = await findCustomer();
      if (found) {
        showCustomer(found);
      } else {
        setCustomer(null);
        setIsNew(Boolean(documentNumber.trim()));
      }
    } catch (searchError) {
      setLocalError(searchError instanceof Error ? searchError.message : "No se pudieron buscar clientes.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setLocalError("");
    if (cash === 0 && qr === 0) {
      setLocalError("Debe ingresar al menos un monto de pago.");
      return;
    }
    if (Math.round((cash + qr) * 100) < Math.round(total * 100)) {
      setLocalError(`El monto recibido es insuficiente (Recibido: Bs ${(cash + qr).toFixed(2)}, Total: Bs ${total.toFixed(2)})`);
      return;
    }
    const number = documentNumber.trim();
    // Sin CI no se registra al cliente, así que el correo y el complemento no tendrían dónde guardarse.
    if (!number && (email.trim() || complement.trim())) {
      setLocalError("Para guardar el correo o el complemento, escribe el CI o NIT del cliente.");
      return;
    }
    let selected = customer;
    if (number && !selected) {
      setBusy(true);
      try {
        selected = await findCustomer();
        const differs = (typed: string, saved?: string | null) => Boolean(typed.trim()) && typed.trim().toUpperCase() !== (saved ?? "").toUpperCase();
        if (selected && (differs(name, selected.nombre) || differs(email, selected.correo) || differs(complement, selected.complemento))) {
          showCustomer(selected);
          throw new Error("Este CI ya está registrado. Revisa sus datos y confirma otra vez.");
        }
        if (!selected) {
          if (!name.trim()) {
            setIsNew(true);
            throw new Error("Debe completar el nombre para poder guardar la factura.");
          }
          // Sin internet el cliente nuevo no frena el cobro: su nombre y CI quedan en la venta.
          const response = await fetch("/api/clientes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nombre: name.trim().toUpperCase(),
              tipoDocumento: documentType,
              nitCi: number,
              complemento: complement.trim() || null,
              correo: email.trim() || null,
            }),
          }).catch(() => null);
          if (response && response.status < 500) {
            const result = (await response.json()) as { error?: string; offline?: boolean; customer?: Customer };
            if (!result.offline) {
              if (!response.ok || !result.customer) throw new Error(result.error || "No se pudo registrar el cliente");
              selected = result.customer;
            }
          }
        }
        setCustomer(selected);
      } catch (customerError) {
        setLocalError(customerError instanceof Error ? customerError.message : "No se pudo registrar el cliente");
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    onConfirm({
      customerId: selected?.id ?? null,
      customerName: selected?.nombre ?? name.trim().toUpperCase(),
      customerDocument: selected?.nitCi ?? number.toUpperCase(),
      documentType,
      cash,
      qr,
      cashUsd: round(amount(cashUsd)),
      qrUsd: round(amount(qrUsd)),
    });
  }

  const field = "h-8 border-0 border-b border-slate-300 bg-transparent px-1 text-sm outline-none focus:border-[var(--orbix-brand)]";
  const money = (value: string, set: (next: string) => void, label: string) => (
    <input
      type="number"
      min="0"
      step="0.01"
      value={value}
      aria-label={label}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => set(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Enter") void confirm(); }}
      className="h-9 w-full border-0 bg-transparent px-2 text-right text-sm font-semibold text-slate-800 outline-none focus:rounded focus:bg-[var(--orbix-brand-soft)]"
    />
  );
  const shownError = localError || error;

  return (
    <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4">
      <div role="dialog" aria-modal="true" aria-label="Método de pago" className="orbix-modal pos-payment flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <div className="relative flex items-center justify-center bg-[var(--orbix-brand)] px-5 py-3 text-white">
          <h2 className="text-base font-bold uppercase tracking-wide">Método de pago</h2>
          <button type="button" onClick={onCancel} aria-label="Cerrar" className="absolute right-4 rounded p-1 hover:bg-white/15"><X size={20} /></button>
        </div>
        <div className="space-y-3 overflow-y-auto p-5">
          <div className="rounded-lg border-2 border-blue-500 bg-blue-50 px-4 py-2 text-xs leading-5 text-blue-900">
            <strong>⚠️ IMPORTANTE:</strong> Ingrese el CI del cliente en el campo de abajo y presione ENTER.
            <br />Si deja vacío, la factura será como <strong>&quot;CONSUMIDOR FINAL&quot;</strong>.
          </div>
          <div className="pos-document-types flex flex-wrap gap-4 text-sm">
            {documentTypes.map((type) => (
              <label key={type} className="flex items-center gap-1">
                <input type="radio" name="tipo_doc" checked={documentType === type} onChange={() => setDocumentType(type)} />
                {type}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              ref={documentInput}
              value={documentNumber}
              maxLength={20}
              placeholder="CI: (F6)"
              onChange={(event) => { setDocumentNumber(event.target.value); resetCustomer(); }}
              onKeyDown={(event) => { if (event.key === "Enter") void lookup(); }}
              className={`${field} w-32`}
            />
            <input value={complement} maxLength={20} readOnly={Boolean(customer)} placeholder="Complemento" onChange={(event) => setComplement(event.target.value)} className={`${field} w-32`} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-700">
              Nombre Fiscal / Razón Social:{documentNumber.trim() && !customer ? <span className="text-rose-600"> *</span> : null}
              <input value={name} maxLength={150} readOnly={Boolean(customer)} placeholder="Ingrese nombre del cliente" onChange={(event) => setName(event.target.value)} className={`${field} w-full`} />
            </label>
            <label className="text-xs text-slate-700">
              Email (Opcional)
              <input type="email" value={email} maxLength={254} readOnly={Boolean(customer)} placeholder="opcional" onChange={(event) => setEmail(event.target.value)} className={`${field} w-full`} />
            </label>
          </div>
          {isNew && (
            <p className="rounded border-2 border-red-600 bg-red-50 px-3 py-2 text-xs text-red-900">
              <strong className="text-red-600">⚠️ Cliente Nuevo:</strong> Debe completar el nombre para poder guardar la factura.
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <strong className="flex-1 text-center text-3xl font-extrabold text-[var(--orbix-brand)]">Bs {total.toFixed(2)}</strong>
            <button
              type="button"
              onClick={() => { setCashBs(total.toFixed(2)); setCashUsd("0.00"); setQrBs("0.00"); setQrUsd("0.00"); }}
              className="rounded-md border border-[var(--orbix-brand)] px-3 py-1.5 text-xs font-semibold text-[var(--orbix-brand)] hover:bg-[var(--orbix-brand-soft)]"
            >
              Importe exacto
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-[var(--orbix-brand)] text-xs text-white">
                  <th className="w-[40%] px-3 py-2 text-left">Método de Pago</th>
                  <th className="px-3 py-2 text-right">Importe Bs <span aria-label="obligatorio">*</span></th>
                  <th className="px-3 py-2 text-right">Importe $us</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className="px-3 py-2 font-semibold text-slate-700"><span className="flex items-center gap-2"><Banknote size={16} className="text-emerald-600" /> EFECTIVO</span></td>
                  <td className="px-3 py-1">{money(cashBs, setCashBs, "Efectivo en bolivianos")}</td>
                  <td className="px-3 py-1">{money(cashUsd, setCashUsd, "Efectivo en dólares")}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-700"><span className="flex items-center gap-2"><QrCode size={16} className="text-blue-600" /> QR / BILLETERA</span></td>
                  <td className="px-3 py-1">{money(qrBs, setQrBs, "QR en bolivianos")}</td>
                  <td className="px-3 py-1">{money(qrUsd, setQrUsd, "QR en dólares")}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-right text-sm"><span className="text-slate-500">Cambio:</span> <strong className="text-[var(--orbix-brand)]">{change.toFixed(2)}</strong></p>
          {shownError && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{shownError}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button type="button" onClick={onCancel} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold">Cancelar</button>
          <button type="button" onClick={() => void confirm()} disabled={selling || busy} className="h-10 rounded-md bg-emerald-600 px-5 text-sm font-bold text-white disabled:opacity-50">
            {selling ? "Emitiendo..." : "Confirmar Pago"}
          </button>
        </div>
      </div>
    </div>
  );
}
