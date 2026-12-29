// ============================================================
// Clientes de la caja de mayoreo — historial, precios y avisos
// ============================================================
//
// Un cliente se identifica con su celular (10 dígitos). La tarjeta de código
// de barras es opcional y solo sirve para encontrarlo: no es del cashback.
//   - Precio: en cada cobro especial paga SU precio desde 1 pieza. Se lo pone
//     admin opción por opción; donde no le puso, es el de mayoreo
//     (`precioDeCliente` y `aplicarPreciosCarrito` en mayoreo.ts).
//   - Compras: el servidor suma el total cobrado (`montoCobro`) de cada venta
//     donde se identificó: a su total de siempre, a su día y a su historial.
//   - Semáforo: los días que lleva sin comprar.
//   - Valor: cuánto compra en promedio cada 25 días. Se usa una media móvil
//     (sus últimos 75 días, o desde que se registró si es más nuevo) para que
//     una sola compra grande o una semana floja no lo cambie todo. Se calcula
//     al verlo, con la fecha de hoy: no hay nada que recalcular de noche.
//   - Grupo: sale en «Clientes nuevos» hasta que admin marca que ya está en
//     el grupo de WhatsApp.
//
// El servidor (functions/lib/clienteEspecial.js) tiene copia a mano del día de
// México y de la validación del registro: si cambias una, cambia la otra.
// Tests en admin-web/src/lib/__tests__/clienteEspecial.test.ts.
// Puro: sin Firestore ni React.

import { normalizarTelefono10 } from "./cashbackMayoreo";
import { ean13Ok } from "./puntos";
import type {
  ClienteEspecial,
  CobroEspecial,
  ConfigClientesEspeciales,
  RespuestaInvitacion,
  Venta,
} from "./schema";

export const MAX_NOMBRE_CLIENTE_ESPECIAL = 60;

// Hora de México: UTC−6 fija desde 2022 (igual que el cashback de mayoreo).
const OFFSET_MX_MS = 6 * 60 * 60 * 1000;
const DIA_MS = 86_400_000;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Número de día en México (para restar días sin horas de por medio). */
function numeroDia(ms: number): number {
  return Math.floor((ms - OFFSET_MX_MS) / DIA_MS);
}

/** 00:00 (México) del día de `ms`. */
export function inicioDiaMX(ms: number): number {
  return numeroDia(ms) * DIA_MS + OFFSET_MX_MS;
}

/** "2026-12-28": el día de `ms` en México. Llave de `porDia`. */
export function diaMX(ms: number): string {
  return new Date(ms - OFFSET_MX_MS).toISOString().slice(0, 10);
}

/** 00:00 (México) del día "2026-12-28"; NaN si no es una fecha. */
export function msDeDiaMX(dia: string): number {
  return Date.parse(`${dia}T00:00:00Z`) + OFFSET_MX_MS;
}

/** Centavos → "$1,250" (o "$1,250.50"). */
export function pesosClienteEspecial(centavos: number): string {
  const n = Math.max(0, Math.round(centavos)) / 100;
  const entero = Math.floor(n);
  const miles = String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return Number.isInteger(n) ? `$${miles}` : `$${miles}.${(n - entero).toFixed(2).slice(2)}`;
}

/** "14 dic", o "14 dic 2025" si no es de este año (hora de México). */
export function fechaCortaMX(ms: number, ahoraMs: number = Date.now()): string {
  const local = new Date(ms - OFFSET_MX_MS);
  const corta = `${local.getUTCDate()} ${MESES[local.getUTCMonth()]}`;
  const anio = local.getUTCFullYear();
  return anio === new Date(ahoraMs - OFFSET_MX_MS).getUTCFullYear() ? corta : `${corta} ${anio}`;
}

/** "5512345678" → "55 1234 5678". */
export function telefonoLegible(tel: string): string {
  return /^\d{10}$/.test(tel) ? `${tel.slice(0, 2)} ${tel.slice(2, 6)} ${tel.slice(6)}` : tel;
}

// ---------- Semáforo ----------

export type ColorSemaforo = "verde" | "amarillo" | "naranja" | "rojo";

/** Días sin comprar desde los que cambia el color. */
export const DIAS_SEMAFORO = { amarillo: 10, naranja: 15, rojo: 25 } as const;

export type SemaforoCliente = {
  color: ColorSemaforo;
  /** Días desde su última compra (desde que se registró, si no ha comprado). */
  dias: number;
  /** Ya compró alguna vez. */
  compro: boolean;
};

export function semaforoCliente(
  c: Pick<ClienteEspecial, "altaISO" | "ultimaCompraISO">,
  ahoraMs: number,
): SemaforoCliente {
  const compro = !!c.ultimaCompraISO;
  const desde = Date.parse(c.ultimaCompraISO ?? c.altaISO);
  const dias = Number.isFinite(desde) ? Math.max(0, numeroDia(ahoraMs) - numeroDia(desde)) : 0;
  const color =
    dias >= DIAS_SEMAFORO.rojo
      ? "rojo"
      : dias >= DIAS_SEMAFORO.naranja
        ? "naranja"
        : dias >= DIAS_SEMAFORO.amarillo
          ? "amarillo"
          : "verde";
  return { color, dias, compro };
}

/** «Compró hoy», «12 días sin venir», «Sin compras (12 días registrado)». */
export function textoSemaforo(s: SemaforoCliente): string {
  const dias = `${s.dias} ${s.dias === 1 ? "día" : "días"}`;
  if (!s.compro) return s.dias === 0 ? "Se registró hoy" : `Sin compras (${dias} registrado)`;
  return s.dias === 0 ? "Compró hoy" : `${dias} sin venir`;
}

// ---------- Cliente de valor ----------

/** Cada cuántos días se mide lo que compra. */
export const DIAS_PERIODO_CLIENTE = 25;
/** Días que promedia: tres periodos. */
export const DIAS_PROMEDIO_CLIENTE = 75;
/** Si admin no ha puesto otra cifra: de valor es más de $3,000 cada 25 días. */
export const VALOR_CLIENTE_PESOS = 3000;

/** Lo que admin puso como mínimo para «de valor», en pesos. */
export function valorMinimoCliente(
  config: Partial<ConfigClientesEspeciales> | null | undefined,
): number {
  const v = config?.valorPesos;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : VALOR_CLIENTE_PESOS;
}

export type ValorCliente = {
  /** Lo que compra en promedio cada 25 días, en centavos. */
  promedioCentavos: number;
  /** Compra más del mínimo. */
  deValor: boolean;
  /** Ya no llega al mínimo, pero hace 25 días o menos sí llegaba. */
  dejoDeSerlo: boolean;
};

export function valorCliente(
  c: Pick<ClienteEspecial, "altaISO" | "porDia">,
  ahoraMs: number,
  minimoPesos: number,
): ValorCliente {
  const hoy = numeroDia(ahoraMs);
  const alta = Date.parse(c.altaISO);
  const diaAlta = Number.isFinite(alta) ? numeroDia(alta) : hoy;
  const compras = Object.entries(c.porDia ?? {}).map(
    ([dia, centavos]) => [numeroDia(msDeDiaMX(dia)), Number(centavos) || 0] as const,
  );
  const promedioAl = (dia: number): number => {
    if (dia < diaAlta) return 0;
    // Un cliente nuevo se mide desde que se registró, pero nunca contra menos
    // de un periodo: $900 en su primer día no son $22,500 cada 25 días.
    const dias = Math.min(
      DIAS_PROMEDIO_CLIENTE,
      Math.max(DIAS_PERIODO_CLIENTE, dia - diaAlta + 1),
    );
    let suma = 0;
    for (const [d, centavos] of compras) {
      if (d <= dia && d > dia - DIAS_PROMEDIO_CLIENTE) suma += centavos;
    }
    return Math.round((suma * DIAS_PERIODO_CLIENTE) / dias);
  };
  const minimo = minimoPesos * 100;
  const promedioCentavos = promedioAl(hoy);
  const deValor = promedioCentavos > minimo;
  let dejoDeSerlo = false;
  for (let d = 1; !deValor && !dejoDeSerlo && d <= DIAS_PERIODO_CLIENTE; d++) {
    dejoDeSerlo = promedioAl(hoy - d) > minimo;
  }
  return { promedioCentavos, deValor, dejoDeSerlo };
}

// ---------- Avisos para admin ----------

export type EstadoCliente = {
  cliente: ClienteEspecial;
  semaforo: SemaforoCliente;
  valor: ValorCliente;
};

export function estadoCliente(
  cliente: ClienteEspecial,
  ahoraMs: number,
  minimoPesos: number,
): EstadoCliente {
  return {
    cliente,
    semaforo: semaforoCliente(cliente, ahoraMs),
    valor: valorCliente(cliente, ahoraMs, minimoPesos),
  };
}

/**
 * De quién hay que avisar: los que dejan de venir (amarillo, naranja o rojo) y
 * los que dejaron de ser de valor. Primero los de valor (o que lo eran), luego
 * los que más compran; los que se fueron hace mucho quedan al final.
 */
export function avisosDeClientes(estados: readonly EstadoCliente[]): EstadoCliente[] {
  const importante = (e: EstadoCliente) => (e.valor.deValor || e.valor.dejoDeSerlo ? 0 : 1);
  return estados
    .filter((e) => e.semaforo.color !== "verde" || e.valor.dejoDeSerlo)
    .sort(
      (a, b) =>
        importante(a) - importante(b) ||
        b.valor.promedioCentavos - a.valor.promedioCentavos ||
        a.semaforo.dias - b.semaforo.dias ||
        a.cliente.nombre.localeCompare(b.cliente.nombre, "es"),
    );
}

/** Los que faltan de meter al grupo de WhatsApp; el más nuevo primero. */
export function clientesNuevos(clientes: readonly ClienteEspecial[]): ClienteEspecial[] {
  return clientes
    .filter((c) => !c.grupoISO)
    .sort((a, b) => (a.altaISO < b.altaISO ? 1 : a.altaISO > b.altaISO ? -1 : 0));
}

// ---------- Invitación al terminar la venta ----------

/** Una venta de más de esto sin cliente: se le invita al grupo. */
export const MINIMO_INVITACION_PESOS = 700;

export function tocaInvitar(v: Pick<Venta, "montoCobro" | "clienteEspecial">): boolean {
  return !v.clienteEspecial && Number(v.montoCobro) > MINIMO_INVITACION_PESOS;
}

/** Lo que se contestó (`Venta.invitacionGrupo`), como lo ve admin. */
export const ETIQUETA_INVITACION: Record<RespuestaInvitacion, string> = {
  acepto: "Aceptó",
  noQuiso: "No quiso",
  sinContestar: "Sin contestar",
};

// ---------- Precio por cliente (captura de admin) ----------

/** A centavos cerrados: nadie cobra $19.555. */
const aCentavos = (pesos: number): number => Math.round(pesos * 100) / 100;

/** Qué está mal en el precio que admin escribe para un cliente, o null. Vacío
 *  o igual al de mayoreo = sin precio propio. */
export function validarPrecioCliente(
  texto: string,
  o: Pick<CobroEspecial, "nombre" | "precio">,
): string | null {
  const t = (texto ?? "").trim();
  if (!t) return null;
  const n = aCentavos(Number(t));
  if (!Number.isFinite(n) || n <= 0) return `${o.nombre}: el precio debe ser mayor que 0`;
  if (n > o.precio) {
    return `${o.nombre}: su precio ($${n}) no puede ser más alto que el de mayoreo ($${o.precio})`;
  }
  return null;
}

/** El precio propio que se guarda, o null si se queda con el de mayoreo.
 *  Validar antes con `validarPrecioCliente`. */
export function precioClienteDeTexto(
  texto: string,
  o: Pick<CobroEspecial, "precio">,
): number | null {
  const t = (texto ?? "").trim();
  const n = aCentavos(Number(t));
  return t && n !== o.precio ? n : null;
}

// ---------- Registro y búsqueda ----------

export type RegistroClienteEspecial = {
  nombre: string;
  telefono: string;
  tarjeta?: string;
};

/** Qué está mal en el nombre, o null. */
export function validarNombreClienteEspecial(nombre: string): string | null {
  const n = (nombre ?? "").trim();
  if (!n) return "Falta el nombre";
  if (n.length > MAX_NOMBRE_CLIENTE_ESPECIAL) {
    return `El nombre no puede pasar de ${MAX_NOMBRE_CLIENTE_ESPECIAL} letras`;
  }
  return null;
}

/** El celular en 10 dígitos (acepta espacios y lada), o null. */
export function celularCliente(texto: string): string | null {
  const digitos = String(texto ?? "").replace(/\D/g, "");
  return digitos.length >= 10 && digitos.length <= 12 ? normalizarTelefono10(digitos) : null;
}

/** Qué está mal en el registro, o null. */
export function validarRegistroClienteEspecial(r: RegistroClienteEspecial): string | null {
  const nombre = validarNombreClienteEspecial(r.nombre);
  if (nombre) return nombre;
  if (!celularCliente(r.telefono)) return "El celular debe tener 10 números";
  const tarjeta = (r.tarjeta ?? "").trim();
  if (tarjeta && !ean13Ok(tarjeta)) return "La tarjeta no es válida (13 números)";
  return null;
}

/** El cliente de la lista con esa tarjeta (13 dígitos) o ese celular. */
export function buscarClienteEspecial<T extends Pick<ClienteEspecial, "telefono" | "tarjeta">>(
  clientes: readonly T[],
  texto: string,
): T | null {
  const t = String(texto ?? "").trim();
  if (/^\d{13}$/.test(t)) return clientes.find((c) => c.tarjeta === t) ?? null;
  const tel = celularCliente(t);
  return tel ? (clientes.find((c) => c.telefono === tel) ?? null) : null;
}
