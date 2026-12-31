import { ymdPaddedMX } from "@shared";

const UN_DIA_MS = 24 * 60 * 60 * 1000;

/** «Hoy», «Ayer» o «Lunes 28 de diciembre» (con el año si es otro). Recibe el día
 *  como «2026-12-28» o «20261228»; `ahora` es para las pruebas. */
export function nombreDeDia(dia: string, ahora = new Date()): string {
  const ymd = dia.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  const hoy = ymdPaddedMX(ahora);
  if (ymd === hoy) return "Hoy";
  if (ymd === ymdPaddedMX(new Date(ahora.getTime() - UN_DIA_MS))) return "Ayer";
  // El día ya es de México: a mediodía UTC no se mueve de fecha.
  const fecha = Date.parse(`${ymd}T12:00:00Z`);
  if (Number.isNaN(fecha)) return dia;
  const texto = new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(ymd.slice(0, 4) === hoy.slice(0, 4) ? {} : { year: "numeric" }),
  })
    .format(fecha)
    .replace(",", "");
  return texto[0].toUpperCase() + texto.slice(1);
}

const formatoHora = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** «5:30 p.m.», en hora de México. Vacío si no es una fecha. */
export function horaDe(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? "" : formatoHora.format(ms);
}
