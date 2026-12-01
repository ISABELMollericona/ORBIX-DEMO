"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Banknote, LoaderCircle, Store } from "lucide-react";

type Branch = { id: number; nombre: string };
type CashSession = {
  id: number;
  montoApertura: number;
  fechaApertura: string;
  sucursal: Branch | null;
};

type CashState = { branches?: Branch[]; session?: CashSession | null; error?: string };

async function fetchCashState() {
  const response = await fetch("/api/caja", { cache: "no-store" });
  const result = (await response.json()) as CashState;
  if (!response.ok) throw new Error(result.error || "No se pudo consultar la caja.");
  return result;
}

export default function CajaPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [session, setSession] = useState<CashSession | null>(null);
  const [branchId, setBranchId] = useState("");
  const [openingAmount, setOpeningAmount] = useState("0.00");
  const [closingAmount, setClosingAmount] = useState("0.00");
  const [movementType, setMovementType] = useState<"INGRESO" | "EGRESO">("EGRESO");
  const [movementConcept, setMovementConcept] = useState("");
  const [movementAmount, setMovementAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    void fetchCashState()
      .then((result) => {
        if (!active) return;
        const availableBranches = result.branches ?? [];
        setBranches(availableBranches);
        setSession(result.session ?? null);
        if (result.session) setClosingAmount(String(result.session.montoApertura));
        if (availableBranches.length) {
          setBranchId((current) => current || String(availableBranches[0].id));
        }
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error ? loadError.message : "No se pudo consultar la caja.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function openCash(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);
    setSubmitting(true);
    try {
      const response = await fetch("/api/caja", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: Number(branchId),
          openingAmount: Number(openingAmount),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo abrir la caja.");
      const state = await fetchCashState();
      setBranches(state.branches ?? []);
      setSession(state.session ?? null);
      if (state.session) setClosingAmount(String(state.session.montoApertura));
    } catch (openError) {
      setError(
        openError instanceof Error ? openError.message : "No se pudo abrir la caja.",
      );
    } finally {
      setSubmitting(false);
      setLoading(false);
    }
  }

  async function recordMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/caja/movimientos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: movementType,
          concepto: movementConcept,
          monto: Number(movementAmount),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el movimiento.");
      setSuccess(`${movementType === "INGRESO" ? "Ingreso" : "Egreso"} registrado en efectivo.`);
      setMovementConcept("");
      setMovementAmount("");
    } catch (movementError) {
      setError(
        movementError instanceof Error
          ? movementError.message
          : "No se pudo guardar el movimiento.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function closeCash(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/caja", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ closingAmount: Number(closingAmount) }),
      });
      const result = (await response.json()) as {
        error?: string;
        closing?: { expected: number; counted: number; difference: number };
      };
      if (!response.ok || !result.closing) {
        throw new Error(result.error || "No se pudo cerrar la caja.");
      }
      const difference = result.closing.difference;
      setSuccess(
        `Caja cerrada. Efectivo esperado: ${new Intl.NumberFormat("es-BO", {
          style: "currency",
          currency: "BOB",
        }).format(result.closing.expected)}. Diferencia: ${new Intl.NumberFormat("es-BO", {
          style: "currency",
          currency: "BOB",
        }).format(difference)}.`,
      );
      setSession(null);
    } catch (closeError) {
      setError(
        closeError instanceof Error ? closeError.message : "No se pudo cerrar la caja.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
          Operaciones
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
          Apertura de caja
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Elige una sucursal y registra el efectivo inicial antes de vender.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </p>
      )}
      {success && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {success}
        </p>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Consultando estado de caja…
        </div>
      ) : session ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="space-y-5 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm lg:col-span-2">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                <Banknote size={21} />
              </span>
              <div>
                <p className="font-semibold text-slate-900">Tienes una caja abierta</p>
                <p className="mt-1 text-sm text-slate-500">
                  {session.sucursal?.nombre ?? "Sucursal"} · Fondo inicial{" "}
                  {new Intl.NumberFormat("es-BO", {
                    style: "currency",
                    currency: "BOB",
                  }).format(session.montoApertura)}
                </p>
              </div>
            </div>
            <Link
              href="/ventas"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Ir al punto de venta
              <ArrowRight size={16} />
            </Link>
          </section>

          <form
            onSubmit={recordMovement}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="font-semibold text-slate-900">Movimiento de efectivo</h2>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Tipo</span>
              <select
                value={movementType}
                onChange={(event) => setMovementType(event.target.value as "INGRESO" | "EGRESO")}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="EGRESO">Egreso de caja</option>
                <option value="INGRESO">Ingreso de efectivo</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Concepto</span>
              <input
                required
                minLength={2}
                maxLength={120}
                value={movementConcept}
                onChange={(event) => setMovementConcept(event.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Monto (BOB)</span>
              <input
                required
                type="number"
                min="0.01"
                max="1000000"
                step="0.01"
                value={movementAmount}
                onChange={(event) => setMovementAmount(event.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </label>
            <button
              disabled={submitting}
              className="h-10 w-full rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Registrar movimiento
            </button>
          </form>

          <form
            onSubmit={closeCash}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="font-semibold text-slate-900">Cierre y arqueo</h2>
            <p className="text-sm leading-5 text-slate-500">
              Cuenta el efectivo disponible. ORBIX comparará el monto con el fondo inicial, las ventas
              en efectivo y los movimientos registrados.
            </p>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Efectivo contado (BOB)</span>
              <input
                required
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                value={closingAmount}
                onChange={(event) => setClosingAmount(event.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </label>
            <button
              disabled={submitting}
              className="h-10 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Cerrar caja y registrar arqueo
            </button>
          </form>
        </div>
      ) : branches.length === 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <p className="font-semibold text-amber-950">No tienes sucursales asignadas</p>
          <p className="mt-1 text-sm leading-6 text-amber-900">
            Asigna este usuario a una sucursal activa antes de abrir una caja.
          </p>
        </section>
      ) : (
        <form
          onSubmit={openCash}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Sucursal</span>
            <select
              required
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10"
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">
              Fondo de apertura (BOB)
            </span>
            <input
              required
              type="number"
              min="0"
              max="1000000"
              step="0.01"
              value={openingAmount}
              onChange={(event) => setOpeningAmount(event.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10"
            />
          </label>
          <button
            disabled={submitting || !branchId}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? <LoaderCircle size={16} className="animate-spin" /> : <Store size={16} />}
            Abrir caja
          </button>
        </form>
      )}
    </div>
  );
}
