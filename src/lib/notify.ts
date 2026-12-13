// Avisos y confirmaciones como en CHAVIX (menu.blade.php: CHAVIXToast y CHAVIXConfirm). Solo en el navegador.

export type ToastType = "success" | "error" | "warning" | "info";

const titles: Record<ToastType, string> = { success: "Éxito", error: "Error", warning: "Aviso", info: "Información" };
const colors: Record<ToastType, string> = {
  success: "linear-gradient(135deg,rgba(16,185,129,.95),rgba(5,150,105,.95))",
  error: "linear-gradient(135deg,rgba(239,68,68,.95),rgba(185,28,28,.95))",
  warning: "linear-gradient(135deg,rgba(245,158,11,.95),rgba(217,119,6,.95))",
  info: "linear-gradient(135deg,rgba(6,182,212,.95),rgba(14,116,144,.95))",
};

function detectType(message: string): ToastType {
  const lower = message.toLowerCase();
  if (/error|falló|fallo|no se pudo|no encontr|conexión|insuficiente/.test(lower)) return "error";
  if (/guardad|registrad|correcta|exitosa|éxito|cerrada|abierta|confirmad|aprobad/.test(lower)) return "success";
  if (/desarrollo|próximamente|obligatori|seleccion|agrega|cargue|ingres/.test(lower)) return "warning";
  return "info";
}

export function toast(message: string, type: ToastType = detectType(message)) {
  let container = document.getElementById("orbix-toasts");
  if (!container) {
    container = document.createElement("div");
    container.id = "orbix-toasts";
    container.style.cssText = "position:fixed;top:64px;right:16px;z-index:99999;display:flex;flex-direction:column;gap:8px;max-width:380px;width:calc(100% - 32px);pointer-events:none";
    document.body.appendChild(container);
  }
  const box = document.createElement("div");
  box.setAttribute("role", type === "error" ? "alert" : "status");
  box.style.cssText = `pointer-events:auto;display:flex;gap:10px;padding:12px 16px;border-radius:10px;color:#fff;font-size:13px;line-height:1.45;box-shadow:0 8px 30px rgba(0,0,0,.25);white-space:pre-line;background:${colors[type]}`;
  const body = document.createElement("div");
  body.style.cssText = "flex:1;min-width:0";
  const title = document.createElement("div");
  title.textContent = titles[type];
  title.style.cssText = "font-weight:700;font-size:12.5px;text-transform:uppercase;letter-spacing:.4px;opacity:.85";
  const text = document.createElement("div");
  text.textContent = message;
  body.append(title, text);
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Cerrar");
  close.textContent = "×";
  close.style.cssText = "background:none;border:none;color:#fff;font-size:18px;line-height:1;cursor:pointer;align-self:flex-start";
  close.onclick = () => box.remove();
  box.append(body, close);
  container.appendChild(box);
  while (container.children.length > 5) container.firstChild?.remove();
  window.setTimeout(() => box.remove(), 4000);
}

export function confirmDialog(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:99998;display:flex;align-items:center;justify-content:center";
    const box = document.createElement("div");
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-modal", "true");
    box.style.cssText = "background:#fff;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.3);padding:28px 24px 20px;max-width:380px;width:90%;text-align:center";
    const text = document.createElement("p");
    text.textContent = message;
    text.style.cssText = "font-size:14px;color:#1e293b;line-height:1.5;margin:0 0 20px;white-space:pre-line";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:10px";
    const finish = (answer: boolean) => {
      window.removeEventListener("keydown", onKey);
      overlay.remove();
      resolve(answer);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish(false);
    };
    for (const [label, answer, style] of [
      ["Cancelar", false, "border:1.5px solid #e2e8f0;background:#fff;color:#475569"],
      ["Confirmar", true, "border:none;background:var(--orbix-brand);color:#fff"],
    ] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.style.cssText = `flex:1;padding:10px 16px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;${style}`;
      button.onclick = () => finish(answer);
      actions.appendChild(button);
    }
    overlay.onclick = (event) => {
      if (event.target === overlay) finish(false);
    };
    window.addEventListener("keydown", onKey);
    box.append(text, actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  });
}
