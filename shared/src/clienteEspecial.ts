// ============================================================
// Clientes con precio especial — cajas de mayoreo (aparte del cashback)
// ============================================================
//
// Un cliente se registra en la caja de mayoreo (teléfono, nombre y tarjeta
// opcional). Sus meses se cuentan desde el día del registro (del 15 al 14,
// en hora de México):
//   - El primer mes (mes 0) tiene precio especial.
//   - Desde el segundo, lo tiene si el mes anterior compró $1,000 o más. Si
//     no llega, el mes siguiente va sin precio especial; si en ese mes sí
//     llega, lo recupera el mes que sigue.
// Cuenta el total cobrado (`montoCobro`) de cada venta donde se identificó,
// en el mes de la fecha de la venta. Lo suma el servidor
// (`acumularCompraClienteEspecial`).
//
// La lógica del servidor (functions/lib/clienteEspecial.js) es una copia a
// mano de la de aquí: si cambias una, cambia la otra. Tests en
// admin-web/src/lib/__tests__/clienteEspecial.test.ts.
// Puro: sin Firestore ni React.

import { normalizarTelefono10, sumarVigencia } from "./cashbackMayoreo";
import { ean13Ok } from "./puntos";
import type { ClienteEspecial } from "./schema";

/** $1,000 al mes, en centavos, para conservar el precio especial. */
export const MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS = 100_000;
export const MAX_NOMBRE_CLIENTE_ESPECIAL = 60;

// Hora de México: UTC−6 fija desde 2022 (igual que el cashback de mayoreo).
const OFFSET_MX_MS = 6 * 60 * 60 * 1000;
const DIA_MS = 86_400_000;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** 00:00 (México) del día de `ms`. */
export function inicioDiaMX(ms: number): number {
  return Math.floor((ms - OFFSET_MX_MS) / DIA_MS) * DIA_MS + OFFSET_MX_MS;
}

/** Inicio del mes `k` del cliente (k = 0 es el del registro). Un alta el 31
 *  cuenta el mes siguiente desde el último día de los meses cortos. */
export function inicioMesCliente(altaMs: number, k: number): number {
  return sumarVigencia(altaMs, { cantidad: k, unidad: "meses" });
}

/** Número de mes del cliente en el que cae `ms` (0 si es antes del alta). */
export function mesDelCliente(altaMs: number, ms: number): number {
  if (!(ms >= altaMs)) return 0;
  const a = new Date(altaMs - OFFSET_MX_MS);
  const f = new Date(ms - OFFSET_MX_MS);
  let k = Math.max(
    0,
    (f.getUTCFullYear() - a.getUTCFullYear()) * 12 + (f.getUTCMonth() - a.getUTCMonth()),
  );
  while (k > 0 && inicioMesCliente(altaMs, k) > ms) k--;
  while (inicioMesCliente(altaMs, k + 1) <= ms) k++;
  return k;
}

/** Lo comprado en el mes `mes`, en centavos. */
export function compradoEnMes(
  c: Pick<ClienteEspecial, "comprasPorMes">,
  mes: number,
): number {
  const v = c.comprasPorMes?.[String(mes)];
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

export type EstadoClienteEspecial = {
  /** Mes en curso (0 = el del registro). */
  mes: number;
  inicioMs: number;
  /** Inicio del mes siguiente: el mes en curso acaba un día antes. */
  finMs: number;
  /** Lo comprado este mes, en centavos. */
  compradoCentavos: number;
  /** Lo comprado el mes anterior; null en el primer mes. */
  compradoAnteriorCentavos: number | null;
  /** Tiene precio especial este mes. */
  activo: boolean;
  /** Lo que le falta este mes para llegar a $1,000 (0 si ya llegó). */
  faltaCentavos: number;
};

export function estadoClienteEspecial(
  c: Pick<ClienteEspecial, "altaISO" | "comprasPorMes">,
  ahoraMs: number,
): EstadoClienteEspecial {
  const alta = Date.parse(c.altaISO);
  const altaMs = Number.isFinite(alta) ? alta : ahoraMs;
  const mes = mesDelCliente(altaMs, ahoraMs);
  const comprado = compradoEnMes(c, mes);
  const anterior = mes > 0 ? compradoEnMes(c, mes - 1) : null;
  return {
    mes,
    inicioMs: inicioMesCliente(altaMs, mes),
    finMs: inicioMesCliente(altaMs, mes + 1),
    compradoCentavos: comprado,
    compradoAnteriorCentavos: anterior,
    activo: anterior === null || anterior >= MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS,
    faltaCentavos: Math.max(0, MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS - comprado),
  };
}

/** Centavos → "$1,250" (o "$1,250.50"). */
export function pesosClienteEspecial(centavos: number): string {
  const n = Math.max(0, Math.round(centavos)) / 100;
  const entero = Math.floor(n);
  const miles = String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return Number.isInteger(n) ? `$${miles}` : `$${miles}.${(n - entero).toFixed(2).slice(2)}`;
}

/** "14 dic" (hora de México). */
export function fechaCortaMX(ms: number): string {
  const local = new Date(ms - OFFSET_MX_MS);
  return `${local.getUTCDate()} ${MESES[local.getUTCMonth()]}`;
}

/** Lo que la caja y admin dicen del cliente este mes. */
export function textoEstadoClienteEspecial(e: EstadoClienteEspecial): string {
  const meta = pesosClienteEspecial(MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS);
  const llego = e.compradoCentavos >= MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS;
  const comprado = pesosClienteEspecial(e.compradoCentavos);
  const siguiente = fechaCortaMX(e.finMs);
  if (e.activo) {
    const hasta = `Precio especial hasta el ${fechaCortaMX(e.finMs - 1)}`;
    return llego
      ? `${hasta} · ya compró ${comprado}: lo conserva el mes que sigue`
      : `${hasta} · lleva ${comprado} de ${meta}`;
  }
  if (llego) return `Sin precio especial este mes · ya compró ${comprado}: lo recupera el ${siguiente}`;
  const anterior = pesosClienteEspecial(e.compradoAnteriorCentavos ?? 0);
  return `Sin precio especial: el mes pasado compró ${anterior} de ${meta} · si este mes llega a ${meta}, lo recupera el ${siguiente}`;
}

// ---------- Registro y búsqueda ----------

export type RegistroClienteEspecial = {
  nombre: string;
  telefono: string;
  tarjeta?: string;
};

/** Qué está mal en el registro, o null. El teléfono acepta espacios y lada. */
export function validarRegistroClienteEspecial(r: RegistroClienteEspecial): string | null {
  const nombre = (r.nombre ?? "").trim();
  if (!nombre) return "Falta el nombre";
  if (nombre.length > MAX_NOMBRE_CLIENTE_ESPECIAL) {
    return `El nombre no puede pasar de ${MAX_NOMBRE_CLIENTE_ESPECIAL} letras`;
  }
  const digitos = String(r.telefono ?? "").replace(/\D/g, "");
  if (digitos.length < 10 || digitos.length > 12 || !normalizarTelefono10(digitos)) {
    return "El teléfono debe tener 10 números";
  }
  const tarjeta = (r.tarjeta ?? "").trim();
  if (tarjeta && !ean13Ok(tarjeta)) return "La tarjeta no es válida (13 números)";
  return null;
}

/** El cliente de la lista con esa tarjeta (13 dígitos) o ese teléfono. */
export function buscarClienteEspecial<T extends Pick<ClienteEspecial, "telefono" | "tarjeta">>(
  clientes: readonly T[],
  texto: string,
): T | null {
  const t = String(texto ?? "").trim();
  if (/^\d{13}$/.test(t)) return clientes.find((c) => c.tarjeta === t) ?? null;
  const digitos = t.replace(/\D/g, "");
  if (digitos.length < 10 || digitos.length > 12) return null;
  const tel = normalizarTelefono10(digitos);
  return tel ? (clientes.find((c) => c.telefono === tel) ?? null) : null;
}
