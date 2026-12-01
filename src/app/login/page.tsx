import type { Metadata } from "next";
import Image from "next/image";
import { LoginForm } from "./login-form";
import { LoginShowcase } from "./login-showcase";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function LoginPage({
  searchParams,
}: PageProps<"/login">) {
  const { next } = await searchParams;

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
            <span className="login-brand-caption">Gestión para supermercados</span>
          </div>
          <h1>Iniciar sesión</h1>
          <p className="login-description">Ingresa tus credenciales para acceder.</p>
          <LoginForm redirectTo={typeof next === "string" ? next : "/"} />
          <p className="login-copyright">© {new Date().getFullYear()} ORBIX · Gestión comercial</p>
        </section>

        <LoginShowcase />
      </div>
    </main>
  );
}
