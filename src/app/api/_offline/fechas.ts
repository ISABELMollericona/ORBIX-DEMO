// Fechas de los registros que pueden llegar tarde porque se hicieron sin internet.

export const cajaCerradaMessage =
  "Esto se hizo con una caja que ya se cerró. Revisa ese cierre y regístralo a mano.";

/**
 * Hora con la que entra un movimiento en la caja abierta. null: es de una caja anterior.
 * Se toleran 5 minutos por la diferencia de reloj entre el equipo y el servidor.
 */
export function fechaEnCaja(ocurrido: Date | undefined, apertura: Date): Date | undefined | null {
  if (!ocurrido) return undefined;
  if (ocurrido.getTime() < apertura.getTime() - 5 * 60_000) return null;
  return ocurrido < apertura ? apertura : ocurrido;
}

/** Un minuto a cada lado de la hora del registro, para reconocer un doble clic. */
export function ventanaDeRepetido(createdAt: Date | undefined) {
  const time = createdAt?.getTime() ?? Date.now();
  return { gte: new Date(time - 60_000), lte: new Date(time + 60_000) };
}
