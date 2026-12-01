// ============================================================
// Corte de caja — cuentas para mostrar un corte que sigue abierto
// ============================================================
//
// La caja solo guarda los totales del corte al CERRARLO; mientras está en
// curso el documento los trae en "0". Quien quiera enseñar cuánto lleva un
// corte abierto (el admin) los saca de las ventas con estas funciones.

import type { Corte, Venta } from "./schema";
import { pagadaASecundaria } from "./transferencia";

const TZ = "America/Mexico_City";

/** Lo que suman las ventas de un corte, en pesos. */
export type TotalesCorte = {
  efectivo: number;
  transferencia: number;
  /** De `transferencia`, lo que se pagó a la segunda cuenta. */
  transferenciaSecundaria: number;
  tarjeta: number;
  /** Suma de `montoCobro` de todas sus ventas. */
  total: number;
  /** Cuántas ventas entraron en la cuenta. */
  ventas: number;
};

/** Lo que se necesita de una venta para sumarla a su corte. */
export type VentaDeCorte = Pick<Venta, "nodoId" | "montoCobro" | "movimiento"> &
  Partial<
    Pick<Venta, "articulos" | "fecha" | "fechaISO" | "datosPagoDividido" | "cuentaTransferencia">
  >;

/** Cuánto va la hora de México respecto de UTC en ese instante, en ms. */
function desfaseMX(ms: number): number {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(ms));
  const n = (tipo: string) => Number(partes.find((p) => p.type === tipo)!.value);
  const comoUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return comoUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * Instante (ms) de una fecha escrita por la caja. "YYYY-MM-DD HH:mm:ss" no
 * trae zona y es hora de México: se lee así esté donde esté quien mira (la
 * caja la lee con la hora de la tablet, que está en México). Una fecha ISO
 * con zona se lee tal cual. `null` si no se entiende.
 */
export function instanteDeFechaMX(s: string | undefined | null): number | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m) {
    const t = new Date(s.replace(" ", "T")).getTime();
    return Number.isNaN(t) ? null : t;
  }
  const comoUtc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  return comoUtc - desfaseMX(comoUtc);
}

/**
 * Lo que llevan vendido las ventas de un corte: las de su caja desde que
 * abrió. `ventas` son las del día del corte en su sucursal (de todas las
 * cajas; aquí se separan).
 *
 * Es la misma cuenta que hace la caja al cerrar el corte (`calcularTotales`
 * en nodo-web/src/features/cortes/corteService.ts): si cambia una, hay que
 * cambiar la otra.
 */
export function sumarVentasDeCorte(
  corte: Pick<Corte, "nodoId" | "fecha_inicio">,
  ventas: readonly VentaDeCorte[],
): TotalesCorte {
  const desde = instanteDeFechaMX(corte.fecha_inicio);
  const t: TotalesCorte = {
    efectivo: 0,
    transferencia: 0,
    transferenciaSecundaria: 0,
    tarjeta: 0,
    total: 0,
    ventas: 0,
  };
  for (const v of ventas) {
    if (v.nodoId !== corte.nodoId) continue;
    if (!Array.isArray(v.articulos)) continue;
    if (desde !== null) {
      const cuando = instanteDeFechaMX(v.fechaISO) ?? instanteDeFechaMX(v.fecha);
      if (cuando !== null && cuando < desde) continue;
    }
    const monto = Number(v.montoCobro) || 0;
    t.ventas += 1;
    t.total += monto;
    if (v.movimiento === "pagoEfectivo") t.efectivo += monto;
    else if (v.movimiento === "pagoTransferencia") {
      t.transferencia += monto;
      if (pagadaASecundaria(v)) t.transferenciaSecundaria += monto;
    } else if (v.movimiento === "pagoTarjeta") t.tarjeta += monto;
    else if (v.movimiento === "pagoDividido" && v.datosPagoDividido) {
      const d = v.datosPagoDividido;
      t.efectivo += Number(d.efectivo) || 0;
      t.transferencia += Number(d.transferencia) || 0;
      t.tarjeta += Number(d.tarjeta) || 0;
    }
  }
  return t;
}

/**
 * Lo que dice la caja cuando ya tiene un corte abierto hoy y se intenta abrir
 * otro: desde qué hora está abierto y con qué fondo.
 */
export function avisoCorteYaAbierto(
  corte: Pick<Corte, "fecha_inicio" | "fondoInicial">,
): string {
  const hora = /(\d{1,2}:\d{2})(?::\d{2})?\s*$/.exec(corte.fecha_inicio ?? "")?.[1];
  const fondo = Number(corte.fondoInicial ?? "0") || 0;
  const detalle = hora ? ` (desde las ${hora}, fondo $${fondo})` : "";
  return `Esta caja ya tiene un corte abierto hoy${detalle}. No se abrió otro.`;
}

/** Los números de un corte listos para mostrar. */
export type ResumenCorte = {
  /** Fondo con el que abrió la caja. No es venta. */
  fondo: number;
  efectivo: number;
  transferencia: number;
  /** De `transferencia`, lo que se pagó a la segunda cuenta. */
  transferenciaSecundaria: number;
  tarjeta: number;
  total: number;
  /** Efectivo que debería haber en la caja: fondo + ventas en efectivo. */
  esperado: number;
};

/**
 * Resumen de un corte: lo guardado si ya cerró; si sigue abierto, lo que
 * llevan sus ventas (`alMomento`). Sin `alMomento` en un corte abierto
 * devuelve lo guardado, que son ceros.
 */
export function resumenDeCorte(
  corte: Pick<Corte, "estado" | "fondoInicial" | "totalEfectivo" | "totalTransferencia" | "totalTarjeta" | "totalGeneral"> &
    Partial<Pick<Corte, "totalTransferenciaSecundaria">>,
  alMomento?: TotalesCorte | null,
): ResumenCorte {
  const fondo = Number(corte.fondoInicial ?? "0") || 0;
  const vivo = corte.estado !== "corte_finalizado" && alMomento ? alMomento : null;
  const efectivo = vivo ? vivo.efectivo : Number(corte.totalEfectivo) || 0;
  return {
    fondo,
    efectivo,
    transferencia: vivo ? vivo.transferencia : Number(corte.totalTransferencia) || 0,
    transferenciaSecundaria: vivo
      ? vivo.transferenciaSecundaria
      : Number(corte.totalTransferenciaSecundaria ?? "0") || 0,
    tarjeta: vivo ? vivo.tarjeta : Number(corte.totalTarjeta) || 0,
    total: vivo ? vivo.total : Number(corte.totalGeneral) || 0,
    esperado: fondo + efectivo,
  };
}
