"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

export function LogoutButton({ collapsed = false }: { collapsed?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("No se pudo cerrar la sesión.");
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setPending(false);
      console.error(error);
    }
  }

  return (
    <button
      type="button"
      onClick={logout}
      disabled={pending}
      className={`mb-2 flex h-10 w-full items-center rounded-lg border border-rose-900/70 bg-rose-950/70 text-rose-200 transition hover:border-rose-800 hover:bg-rose-900/70 hover:text-white disabled:opacity-50 ${
        collapsed ? "justify-center px-2" : "gap-3 px-3"
      }`}
      aria-label="Salir del sistema"
      title="Salir del sistema"
    >
      <LogOut size={17} />
      {!collapsed && <span className="text-[13px] font-semibold">Salir</span>}
    </button>
  );
}
