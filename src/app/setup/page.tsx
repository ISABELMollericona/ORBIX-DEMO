import { SetupForm } from "@/app/setup/setup-form";

export default function SetupPage() {
  return (
    <main className="gg-setup-page grid min-h-screen place-items-center bg-slate-50 px-4 py-10">
      <section className="gg-setup-card w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">ORBIX · Configuración inicial</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">Crear administrador</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Este paso solo está disponible mientras no existan usuarios en la base de datos.
        </p>
        <SetupForm />
      </section>
    </main>
  );
}
