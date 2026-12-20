import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getBranchAccess } from "@/lib/branch-access";
import { getCurrentUserId } from "@/lib/current-user";
import { LoginForm } from "./login-form";
import { LoginShowcase } from "./login-showcase";

export const metadata: Metadata = { title: "Iniciar sesión" };

// Con una sesión vigente no se vuelven a pedir las credenciales.
async function hasOpenSession() {
  try {
    const userId = await getCurrentUserId();
    return userId !== null && (await getBranchAccess(userId)) !== null;
  } catch (error) {
    console.error("No se pudo comprobar la sesión abierta.", error);
    return false;
  }
}

export default async function LoginPage({
  searchParams,
}: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const redirectTo = typeof next === "string" && /^\/(?![\/\\])/.test(next) && !next.startsWith("/login") ? next : "/";
  if (await hasOpenSession()) redirect(redirectTo);

  return (
    <main className="login-page">
      <div className="login-splash" aria-hidden="true">
        <Image
          src="/orbix-logo.png"
          alt=""
          width={772}
          height={253}
          priority
          className="login-splash-logo"
        />
      </div>

      <div className="login-modal">
        <section className="login-form-panel">
          <div className="login-brand">
            <span className="login-brand-mark">
              <Image
                src="/orbix-logo.png"
                alt="ORBIX"
                width={772}
                height={253}
                priority
                className="login-brand-logo"
              />
            </span>
          </div>
          <h1>Iniciar Sesión</h1>
          <p className="login-description">Ingresa tus credenciales para acceder.</p>
          <LoginForm redirectTo={redirectTo} />
          <p className="login-copyright">© {new Date().getFullYear()} ORBIX</p>
        </section>

        <LoginShowcase />
      </div>
    </main>
  );
}
