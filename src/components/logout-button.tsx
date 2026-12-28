"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import { listarEnvios, usuarioActual } from "@/lib/offline/cola";

export function LogoutButton({ collapsed = false }: { collapsed?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [aviso, setAviso] = useState<{ sinInternet: boolean; pendientes: number } | null>(null);

  async function logout(confirmed = false) {
    setPending(true);
    try {
      if (!confirmed) {
        // Si la lista no se puede leer, no se impide cerrar la sesión.
        const pendientes = await listarEnvios()
          .then((all) => all.filter((envio) => envio.usuarioId === usuarioActual() && (envio.estado === "pendiente" || envio.estado === "error")).length)
          .catch(() => 0);
        if (pendientes > 0) {
          setAviso({ sinInternet: false, pendientes });
          setPending(false);
          return;
        }
      }
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("No se pudo cerrar la sesión.");
      setAviso(null);
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setPending(false);
      setAviso({ sinInternet: true, pendientes: 0 });
      console.error(error);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void logout()}
        disabled={pending}
        className={`flex h-10 w-full items-center rounded-lg border border-rose-900/70 bg-rose-950/70 text-rose-200 transition hover:border-rose-800 hover:bg-rose-900/70 hover:text-white disabled:opacity-50 ${
          collapsed ? "justify-center px-2" : "gap-3 px-3"
        }`}
        aria-label="Cerrar Sesión"
        title="Cerrar Sesión"
      >
        <LogOut size={17} />
        {!collapsed && <span className="text-[13px] font-semibold">Cerrar Sesión</span>}
      </button>
      {aviso && createPortal(
        aviso.sinInternet ? (
          <ModalDialog
            title="No se pudo cerrar la sesión"
            description="Parece que no hay conexión. La sesión sigue abierta en este equipo; vuelve a intentarlo cuando haya internet."
            cancelLabel="Entendido"
            confirmLabel="Reintentar"
            busy={pending}
            onClose={() => setAviso(null)}
            onConfirm={() => void logout(true)}
          />
        ) : (
          <ModalDialog
            title="Hay registros sin enviar"
            description={`Tienes ${aviso.pendientes === 1 ? "1 registro que todavía no llegó" : `${aviso.pendientes} registros que todavía no llegaron`} al sistema. Quedan guardados en este equipo, pero solo se enviarán cuando vuelvas a iniciar sesión aquí.`}
            confirmLabel="Cerrar sesión igual"
            destructive
            busy={pending}
            onClose={() => setAviso(null)}
            onConfirm={() => void logout(true)}
          />
        ),
        document.body,
      )}
    </>
  );
}
