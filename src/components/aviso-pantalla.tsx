"use client";

// Aviso de pantalla completa (no existe, sin permiso) dentro del sistema, con el menú lateral a la vista.
export function AvisoPantalla({ codigo, titulo, texto }: { codigo: number; titulo: string; texto: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <section role="alert" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-bold tracking-widest text-[var(--orbix-brand)]">ERROR {codigo}</p>
        <h1 className="mt-2 text-xl font-semibold text-slate-950">{titulo}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{texto}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => window.history.back()} className="h-10 rounded-lg bg-slate-100 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-200">
            Volver atrás
          </button>
          {/* Enlace normal: si el aviso viene de un fallo, se vuelve a cargar todo. */}
          <a href="/" className="inline-flex h-10 items-center rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white">
            Ir al inicio
          </a>
        </div>
      </section>
    </div>
  );
}
