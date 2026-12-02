"use client";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-[50vh] items-center justify-center p-6">
      <section
        role="alert"
        className="max-w-xl rounded-2xl border border-rose-200 bg-white p-6 shadow-sm"
      >
        <h1 className="text-lg font-semibold text-slate-950">No se pudo cargar esta pantalla</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Ocurrió un error al consultar la información. Intenta nuevamente; si el problema continúa,
          revisa la conexión y las migraciones de la base de datos.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-5 h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700"
        >
          Reintentar
        </button>
      </section>
    </main>
  );
}
