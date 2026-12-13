"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { brandColorThemes, isOrbixBrandColor } from "@/lib/brand-color";

const fontSizes = [
  { id: "pequeno", label: "Pequeño", pixels: "14px", preview: "11px" },
  { id: "normal", label: "Normal", pixels: "16px", preview: "14px" },
  { id: "grande", label: "Grande", pixels: "18px", preview: "18px" },
  { id: "muy-grande", label: "Muy grande", pixels: "20px", preview: "22px" },
] as const;

type FontSize = (typeof fontSizes)[number]["id"];

function isFontSize(value: string | null): value is FontSize {
  return fontSizes.some((size) => size.id === value);
}

function subscribeToFontSize(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("orbix:font-size", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("orbix:font-size", onChange);
  };
}

function getFontSizeSnapshot(): FontSize {
  const savedSize = window.localStorage.getItem("orbix-font-size");
  return isFontSize(savedSize) ? savedSize : "normal";
}

async function readApiResponse<T>(response: Response, fallbackError: string): Promise<T> {
  const text = await response.text();
  let payload: unknown;
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new Error(`${fallbackError} El servidor devolvió una respuesta inválida.`);
      }
    }
  }

  if (!response.ok) {
    const apiError =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `${fallbackError} (HTTP ${response.status}).`;
    throw new Error(apiError);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error(`${fallbackError} El servidor devolvió una respuesta vacía o inválida.`);
  }
  return payload as T;
}

export function DashboardPreferences() {
  const fontSize = useSyncExternalStore(subscribeToFontSize, getFontSizeSnapshot, () => "normal");
  const [primaryColor, setPrimaryColor] = useState("#a3182f");
  const [customizationAccess, setCustomizationAccess] = useState<
    "loading" | "allowed" | "denied" | "unknown"
  >("loading");
  const [savingColor, setSavingColor] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/settings/appearance", { cache: "no-store" })
      .then(async (response) => {
        const result = await readApiResponse<{
          primaryColor?: string;
          canCustomize?: boolean;
          error?: string;
        }>(response, "No se pudo cargar la apariencia.");
        if (!result.primaryColor || !isOrbixBrandColor(result.primaryColor)) {
          throw new Error("El color de marca recibido no es válido.");
        }
        if (typeof result.canCustomize !== "boolean") {
          throw new Error("No se pudo verificar el permiso para cambiar los colores.");
        }
        if (active) {
          setPrimaryColor(result.primaryColor);
          setCustomizationAccess(result.canCustomize ? "allowed" : "denied");
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setCustomizationAccess("unknown");
          setError(loadError instanceof Error ? loadError.message : "No se pudo cargar la apariencia.");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const preference = fontSizes.find(({ id }) => id === fontSize);
    if (preference) document.documentElement.style.fontSize = preference.pixels;
  }, [fontSize]);

  function chooseFontSize(size: (typeof fontSizes)[number]) {
    window.localStorage.setItem("orbix-font-size", size.id);
    window.dispatchEvent(new Event("orbix:font-size"));
  }

  async function chooseColor(color: string) {
    setSavingColor(color);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/settings/appearance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ primaryColor: color }),
      });
      const result = await readApiResponse<{ primaryColor?: string; error?: string }>(
        response,
        "No se pudo guardar el color.",
      );
      if (!result.primaryColor || !isOrbixBrandColor(result.primaryColor)) {
        throw new Error("El color guardado recibido no es válido.");
      }
      setPrimaryColor(result.primaryColor);
      setCustomizationAccess("allowed");
      document.documentElement.style.setProperty("--orbix-brand", result.primaryColor);
      window.dispatchEvent(new CustomEvent("orbix:brand-color", { detail: result.primaryColor }));
      setMessage("Esquema de colores actualizado para ORBIX.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el color.");
    } finally {
      setSavingColor("");
    }
  }

  return (
    <section
      className="grid w-full min-w-0 grid-cols-1 gap-5"
      aria-label="Personalización"
    >
      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Personalización — Esquema de colores</h2>
            <p className="mt-1 text-xs text-slate-500">Personaliza la identidad visual de ORBIX.</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
            <span className="size-3 rounded-full" style={{ backgroundColor: primaryColor }} />
            {brandColorThemes.find((theme) => theme.color === primaryColor.toLowerCase())?.name ?? "Personalizado"}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {brandColorThemes.map((theme) => {
            const selected = primaryColor.toLowerCase() === theme.color;
            return (
            <button
              key={theme.color}
              type="button"
              aria-label={`${theme.name}: ${theme.description}`}
              aria-pressed={selected}
              disabled={customizationAccess === "loading" || customizationAccess === "denied" || savingColor !== ""}
              title={
                customizationAccess === "denied"
                  ? "Solo un administrador puede cambiar el esquema"
                  : customizationAccess === "unknown"
                    ? "Se verificará el permiso al guardar"
                    : theme.name
              }
              onClick={() => void chooseColor(theme.color)}
              className={`overflow-hidden rounded-xl border text-left shadow-sm transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${
                selected
                  ? "border-[var(--orbix-brand)] ring-1 ring-[var(--orbix-brand)]"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="flex h-16 overflow-hidden bg-slate-50">
                <span
                  className="flex w-7 shrink-0 flex-col items-center gap-1 border-r border-slate-200 py-2"
                  style={{ backgroundColor: `color-mix(in srgb, ${theme.color} 72%, #111827)` }}
                >
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: theme.color }} />
                  <span className="size-1.5 rounded-full bg-white/50" />
                  <span className="size-1.5 rounded-full bg-white/50" />
                </span>
                <span className="flex-1 space-y-2 p-2">
                  <span
                    className="block h-1.5 w-3/4 rounded"
                    style={{ backgroundColor: `color-mix(in srgb, ${theme.color} 18%, white)` }}
                  />
                  <span className="grid grid-cols-3 gap-1">
                    <span className="h-7 rounded border border-slate-200 bg-white" />
                    <span className="h-7 rounded border border-slate-200 bg-white" />
                    <span
                      className="h-7 rounded"
                      style={{ backgroundColor: `color-mix(in srgb, ${theme.color} 22%, white)` }}
                    />
                  </span>
                </span>
              </div>
              <span className="flex min-h-14 items-center gap-2 px-3 py-2">
                <span className="size-3.5 shrink-0 rounded-full" style={{ backgroundColor: theme.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold uppercase tracking-wide text-slate-800">{theme.name}</span>
                  <span className="mt-0.5 block truncate text-[10px] uppercase tracking-wide text-slate-500">{theme.description}</span>
                </span>
                {savingColor === theme.color ? (
                  <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-[var(--orbix-brand)] border-t-transparent" />
                ) : selected ? (
                  <Check size={15} className="shrink-0 text-[var(--orbix-brand)]" />
                ) : null}
              </span>
            </button>
            );
          })}
        </div>
        {customizationAccess === "loading" && (
          <p className="mt-3 text-xs text-slate-500" role="status">Verificando permisos…</p>
        )}
        {customizationAccess === "denied" && (
          <p className="mt-3 text-xs text-slate-500">Solo un administrador puede cambiar el esquema de colores.</p>
        )}
        {error && (
          <p className="mt-3 text-sm text-rose-700" role="alert">{error}</p>
        )}
        {message && (
          <p className="mt-3 text-sm text-emerald-700" role="status">{message}</p>
        )}
      </div>

      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Tamaño de fuente</h2>
            <p className="mt-1 text-xs text-slate-500">La preferencia se guarda en este navegador.</p>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {fontSizes.find(({ id }) => id === fontSize)?.label}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {fontSizes.map((size) => (
            <button
              key={size.id}
              type="button"
              aria-pressed={fontSize === size.id}
              onClick={() => chooseFontSize(size)}
              className={`flex min-h-16 flex-col items-center justify-center rounded-xl border px-3 py-2 transition ${
                fontSize === size.id
                  ? "border-[var(--orbix-brand)] bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span className="font-semibold" style={{ fontSize: size.preview }}>Aa</span>
              <span className="mt-1 text-xs">{size.label}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
