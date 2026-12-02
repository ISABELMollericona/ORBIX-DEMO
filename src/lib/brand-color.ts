export const brandColorThemes = [
  { name: "Rojo ORBIX", description: "Identidad original", color: "#a3182f" },
  { name: "Rojo intenso", description: "Vibrante y enérgico", color: "#c62828" },
  { name: "Terracota", description: "Cálido y artesanal", color: "#b54832" },
  { name: "Vino", description: "Sobrio y elegante", color: "#76243a" },
  { name: "Turquesa moderno", description: "Fresco y equilibrado", color: "#58b6b3" },
  { name: "Verde natural", description: "Natural y sereno", color: "#22c76a" },
  { name: "Azul corporativo", description: "Profesional y confiable", color: "#3b82f6" },
  { name: "Morado premium", description: "Elegante y exclusivo", color: "#8b5cf6" },
  { name: "Naranja energía", description: "Dinámico y cálido", color: "#f97316" },
  { name: "Rojo coral", description: "Vivo y cercano", color: "#ef4444" },
  { name: "Índigo profesional", description: "Moderno y sofisticado", color: "#6366f1" },
  { name: "Slate elegante", description: "Minimalista y neutro", color: "#64748b" },
  { name: "Rosa moderno", description: "Fresco y contemporáneo", color: "#ec4899" },
  { name: "Cian moderno", description: "Limpio y actual", color: "#06b6d4" },
] as const;

export const defaultBrandColor: string = brandColorThemes[0].color;

export function isOrbixBrandColor(color: string): boolean {
  return brandColorThemes.some((theme) => theme.color === color.toLowerCase());
}
