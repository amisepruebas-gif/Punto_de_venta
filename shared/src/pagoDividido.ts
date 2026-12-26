// ============================================================
// Pago dividido — una venta pagada con dos o más formas de pago
// ============================================================
//
// La venta guarda `movimiento: "pagoDividido"` y en `datosPagoDividido`
// cuánto se cubrió con cada forma; las tres suman `montoCobro`. La comisión
// de la tarjeta va aparte (`comicion`) y solo sobre lo pagado con tarjeta.
// `montoPago` es lo que entregó el cliente: efectivo recibido +
// transferencia + tarjeta + comisión.

import type { Venta } from "./schema";
import { pagadaASecundaria } from "./transferencia";

export type FormaDePago = "efectivo" | "tarjeta" | "transferencia";

export const FORMAS_DE_PAGO: readonly FormaDePago[] = ["efectivo", "tarjeta", "transferencia"];

export const NOMBRE_FORMA: Record<FormaDePago, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  transferencia: "Transferencia",
};

/** Lo que escribe el cajero. `recibido` es el efectivo que entrega el
 *  cliente; vacío = lo entrega exacto. */
export type DivisionCapturada = Record<FormaDePago, string> & { recibido: string };

export const DIVISION_VACIA: DivisionCapturada = {
  efectivo: "",
  tarjeta: "",
  transferencia: "",
  recibido: "",
};

/** Pesos a centavos; vacío, negativo o no numérico = 0. */
function cent(x: unknown): number {
  const n = Number(x);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

/** Pesos con centavos solo si los hay: 1400 → "$1,400", 12.5 → "$12.50". */
export function pesosExactos(n: number): string {
  const r = Math.round(n * 100) / 100;
  return `$${r.toLocaleString("es-MX", {
    minimumFractionDigits: Number.isInteger(r) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export type DivisionResuelta = Record<FormaDePago, number> & {
  /** Lo que falta por repartir (0 si ya está completo o se pasó). */
  faltan: number;
  /** Lo que se repartió de más. */
  sobran: number;
  comision: number;
  /** Lo que se cobra en la terminal: tarjeta + comisión. */
  tarjetaConComision: number;
  /** Efectivo que entrega el cliente. */
  recibido: number;
  cambio: number;
  /** Todo lo que entrega el cliente (`Venta.montoPago`). */
  montoPago: number;
  /** Por qué todavía no se puede cobrar; null = listo. */
  error: string | null;
};

/**
 * Cuentas del pago dividido de una venta de `total` pesos. La tarjeta solo
 * cuenta si la caja tiene terminal vinculada (`conTarjeta`): si se la quitan
 * con el reparto hecho, esa parte vuelve a faltar.
 */
export function resolverDivision(
  d: DivisionCapturada,
  total: number,
  op: { conTarjeta: boolean; comisionPct: number },
): DivisionResuelta {
  const totalC = cent(total);
  const efectivo = cent(d.efectivo);
  const tarjeta = op.conTarjeta ? cent(d.tarjeta) : 0;
  const transferencia = cent(d.transferencia);
  const dif = totalC - efectivo - tarjeta - transferencia;
  // Igual que el cobro solo con tarjeta: la comisión se redondea a pesos.
  const comision = tarjeta > 0 ? Math.round((tarjeta / 100) * op.comisionPct) * 100 : 0;
  const recibido = efectivo === 0 ? 0 : d.recibido.trim() === "" ? efectivo : cent(d.recibido);
  const formas = [efectivo, tarjeta, transferencia].filter((c) => c > 0).length;

  let error: string | null = null;
  if (dif > 0) error = `Faltan ${pesosExactos(dif / 100)} por repartir`;
  else if (dif < 0) error = `Te pasaste por ${pesosExactos(-dif / 100)}`;
  else if (formas < 2) error = "Reparte el total en dos formas de pago o más";
  else if (recibido < efectivo) {
    error = `Faltan ${pesosExactos((efectivo - recibido) / 100)} de efectivo por recibir`;
  }

  return {
    efectivo: efectivo / 100,
    tarjeta: tarjeta / 100,
    transferencia: transferencia / 100,
    faltan: Math.max(0, dif) / 100,
    sobran: Math.max(0, -dif) / 100,
    comision: comision / 100,
    tarjetaConComision: (tarjeta + comision) / 100,
    recibido: recibido / 100,
    cambio: Math.max(0, recibido - efectivo) / 100,
    montoPago: (recibido + transferencia + tarjeta + comision) / 100,
    error,
  };
}

/** Pone en `forma` lo que falta para completar el total. */
export function ponerResto(
  d: DivisionCapturada,
  forma: FormaDePago,
  total: number,
  op: { conTarjeta: boolean },
): DivisionCapturada {
  const otras = FORMAS_DE_PAGO.filter((f) => f !== forma && (f !== "tarjeta" || op.conTarjeta));
  const resto = Math.max(0, cent(total) - otras.reduce((s, f) => s + cent(d[f]), 0));
  return { ...d, [forma]: resto > 0 ? String(resto / 100) : "" };
}

/** Lo que guarda la venta en `datosPagoDividido`. */
export function datosDeDivision(r: Record<FormaDePago, number>): Record<FormaDePago, string> {
  return {
    efectivo: String(r.efectivo),
    tarjeta: String(r.tarjeta),
    transferencia: String(r.transferencia),
  };
}

type VentaPagada = Pick<Venta, "movimiento" | "montoCobro"> &
  Partial<Pick<Venta, "datosPagoDividido" | "cuentaTransferencia">>;

/** Cuánto de `montoCobro` entró por cada forma de pago (sin comisión). Es lo
 *  que suman los cortes, en la caja y en admin. */
export function partesDePago(
  v: VentaPagada,
): Record<FormaDePago, number> & { transferenciaSecundaria: number } {
  const p = { efectivo: 0, tarjeta: 0, transferencia: 0, transferenciaSecundaria: 0 };
  const monto = Number(v.montoCobro) || 0;
  if (v.movimiento === "pagoEfectivo") p.efectivo = monto;
  else if (v.movimiento === "pagoTarjeta") p.tarjeta = monto;
  else if (v.movimiento === "pagoTransferencia") p.transferencia = monto;
  else if (v.movimiento === "pagoDividido" && v.datosPagoDividido) {
    for (const f of FORMAS_DE_PAGO) p[f] = Number(v.datosPagoDividido[f]) || 0;
  }
  if (pagadaASecundaria(v)) p.transferenciaSecundaria = p.transferencia;
  return p;
}

/** Lo que paga el cliente con tarjeta en esa venta (con comisión): es lo que
 *  se manda a la terminal. */
export function montoTarjetaDe(v: {
  movimiento: string;
  montoPago: string;
  comicion?: string;
  datosPagoDividido?: Record<string, unknown>;
}): number {
  if (v.movimiento !== "pagoDividido") return cent(v.montoPago) / 100;
  return (cent(v.datosPagoDividido?.tarjeta) + cent(v.comicion)) / 100;
}

/**
 * Renglones del pago dividido para tickets, historial y admin: cada forma
 * con lo que pagó (la tarjeta, con su comisión) y, si hubo cambio, lo
 * recibido en efectivo. Vacío si la venta no fue de pago dividido.
 */
export function renglonesPagoDividido(v: {
  movimiento: string;
  montoPago: string;
  cambio: string;
  comicion?: string;
  datosPagoDividido?: Record<string, unknown>;
}): Array<{ etiqueta: string; monto: number }> {
  if (v.movimiento !== "pagoDividido" || !v.datosPagoDividido) return [];
  const montos: Record<FormaDePago, number> = {
    efectivo: cent(v.datosPagoDividido.efectivo) / 100,
    tarjeta: cent(v.datosPagoDividido.tarjeta) > 0 ? montoTarjetaDe(v) : 0,
    transferencia: cent(v.datosPagoDividido.transferencia) / 100,
  };
  const r = FORMAS_DE_PAGO.filter((f) => montos[f] > 0).map((f) => ({
    etiqueta: NOMBRE_FORMA[f],
    monto: montos[f],
  }));
  const cambio = cent(v.cambio);
  if (cambio > 0) {
    r.push({ etiqueta: "Efectivo recibido", monto: montos.efectivo + cambio / 100 });
    r.push({ etiqueta: "Cambio", monto: cambio / 100 });
  }
  return r;
}

/** «Efectivo $200 + Tarjeta $300». */
export function textoPagoDividido(
  v: Parameters<typeof renglonesPagoDividido>[0],
): string {
  return renglonesPagoDividido({ ...v, cambio: "0" })
    .map((x) => `${x.etiqueta} ${pesosExactos(x.monto)}`)
    .join(" + ");
}
