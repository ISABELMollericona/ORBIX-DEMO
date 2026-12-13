// Mismo formato que la cabecera de Inicio en CHAVIX: "MARTES, 8 DE DICIEMBRE" y "09:19:32 AM".
const dateFormatter = new Intl.DateTimeFormat("es-BO", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "America/La_Paz",
});
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
  timeZone: "America/La_Paz",
});

export const formatDashboardDate = (date: Date) => dateFormatter.format(date).toLocaleUpperCase("es-BO");
export const formatDashboardTime = (date: Date) => timeFormatter.format(date);
