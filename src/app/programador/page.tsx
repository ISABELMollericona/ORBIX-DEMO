import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { paseValido, sesionDueno } from "@/lib/programador";
import { AccesoProgramador, CerrarProgramador, PanelMigraciones } from "./paneles";

export const metadata: Metadata = { title: "Guía del programador" };
// El acceso se comprueba en cada visita: nunca se guarda armada al compilar.
export const dynamic = "force-dynamic";

function direccionNeon() {
  const propia = process.env.ORBIX_NEON_URL?.trim();
  return propia?.startsWith("https://console.neon.tech/") ? propia : "https://console.neon.tech";
}

function Orden({ children }: { children: string }) {
  return <pre className="mt-2 overflow-x-auto normal-case rounded-lg bg-slate-900 p-3 text-xs leading-5 text-slate-100">{children}</pre>;
}

function Tema({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="rounded-xl border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">{titulo}</summary>
      <div className="mt-3 space-y-2 normal-case [overflow-wrap:anywhere] text-sm leading-6 text-slate-600">{children}</div>
    </details>
  );
}

export default async function ProgramadorPage() {
  const sesion = await sesionDueno();
  if (!sesion) notFound();
  if (!(await paseValido(sesion))) return <AccesoProgramador />;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Guía del programador</h1>
        <CerrarProgramador />
      </div>

      <a
        href={direccionNeon()}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
      >
        <ExternalLink size={16} aria-hidden="true" /> Abrir el panel de Neon
      </a>

      <PanelMigraciones />

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Guía</h2>

        <Tema titulo="Cómo está armado">
          <p>ORBIX es una aplicación web (Next.js) con la base de datos en Neon (PostgreSQL), manejada con Prisma.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>src/app</b>: las pantallas. <b>src/app/api</b>: lo que guarda y consulta.</li>
            <li><b>src/lib</b>: la lógica compartida (permisos, ventas, inventario).</li>
            <li><b>prisma/schema.prisma</b>: las tablas. <b>prisma/migrations</b>: los cambios a la base.</li>
            <li><b>public/sw.js</b> y <b>src/lib/offline</b>: el trabajo sin internet.</li>
            <li><b>desktop</b>: la aplicación de Windows y su instalador. <b>AGENTS.md</b>: leer antes de tocar código.</li>
          </ul>
          <p>Nada se borra: los registros se inactivan.</p>
        </Tema>

        <Tema titulo="Probar sin tocar la base real">
          <p>Abrir la app a secas usa la base <b>real</b> (la del archivo .env). Para probar, desde la carpeta <b>orbix</b>, use siempre este comando, que apunta a la base de pruebas:</p>
          <Orden>node ..\pruebas-rendimiento\entorno.mjs node node_modules\next\dist\bin\next dev -p 3020</Orden>
          <p>El usuario de prueba está en <b>pruebas-rendimiento\credenciales-prueba.env</b>. Arriba, en «Base de datos», se ve a cuál está conectada la app.</p>
        </Tema>

        <Tema titulo="Instalar con una base nueva de Neon">
          <p>No hay que escribir ningún comando. En Vercel, en las variables del proyecto, ponga:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>DATABASE_URL</b> y <b>DIRECT_URL</b>: las dos direcciones que da Neon.</li>
            <li><b>AUTH_SECRET</b>: una frase larga al azar, de 32 caracteres o más. No la cambie después.</li>
            <li><b>ORBIX_ALLOW_INITIAL_SETUP</b> = true, solo para crear el primer usuario. Luego quítela.</li>
          </ul>
          <p>Al publicar, el sistema crea las tablas y los permisos solo. Después entre a <b>/setup</b> y cree el administrador.</p>
        </Tema>

        <Tema titulo="Publicar">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Probar en la base de pruebas.</li>
            <li>Revisar que no vaya ningún archivo con claves (el repositorio de GitHub es público).</li>
            <li>Subir los cambios a la rama <b>main</b>; Vercel publica solo y aplica las migraciones nuevas.</li>
          </ol>
          <p>Si una migración falla, la publicación se detiene y sigue funcionando la versión anterior. El motivo queda en el registro de Vercel.</p>
          <p>El instalador de Windows es aparte: se genera desde <b>desktop</b> y no se publica con esto.</p>
        </Tema>

        <Tema titulo="Crear una migración nueva">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Hacer el cambio en <b>prisma/schema.prisma</b>.</li>
            <li>Crear la carpeta <b>prisma/migrations/AAAAMMDDHHMMSS_nombre</b> (la fecha debe ser posterior a la última) con un archivo <b>migration.sql</b>.</li>
            <li>Escribir solo cambios que agreguen, de preferencia repetibles. Por ejemplo:</li>
          </ol>
          <Orden>{`ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "apodo" TEXT;`}</Orden>
          <p>Probar primero en la base de pruebas. Al publicar se aplica sola.</p>
          <p>No use <b>prisma migrate dev</b>: la base real tiene un registro antiguo y podría pedir reiniciarla.</p>
          <p>Ni el botón ni la publicación aceptan DROP, TRUNCATE, DELETE, BEGIN, COMMIT ni CONCURRENTLY. No revisan si un UPDATE o un cambio de tipo pierde información: eso revíselo usted antes.</p>
        </Tema>
      </section>
    </div>
  );
}
