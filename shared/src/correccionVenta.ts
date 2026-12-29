// ============================================================
// Corrección del total de una venta (la hace admin)
// ============================================================
//
// La caja registró un total que no es lo que entró: p. ej. cobró $100 cuando
// $50 ya se habían pagado de anticipo. Admin escribe cuánto entró ESE DÍA por
// cada forma de pago y por qué; la venta queda con esos números, que son los
// que suman los cortes y los totales, y guarda cómo estaba.
//
// Todo se compara contra lo que registró la caja, aunque ya se haya corregido
// antes: así una corrección mal hecha se arregla con otra, y volver a poner
// lo original la deja como estaba.
//
// La aplica la function `corregirVenta`. `planearCorreccion` está copiada a
// mano en functions/lib/correccionVenta.js: si cambias una, cambia la otra
// (se comparan en admin-web/src/lib/__tests__/correccionVenta.test.ts).

import type {
  CobroDeVenta,
  CorreccionVenta,
  Corte,
  CuentaTransferenciaVenta,
  DiferenciaVenta,
  Venta,
} from "./schema";
import { instanteDeFechaMX } from "./corte";
import {
  FORMAS_DE_PAGO,
  NOMBRE_FORMA,
  partesDePago,
  pesosExactos,
  type FormaDePago,
} from "./pagoDividido";

export const MOTIVO_MINIMO = 3;
export const MOTIVO_MAXIMO = 200;
/** Tope por forma de pago: un cero de más no llega a la venta. */
export const MAXIMO_CORRECCION_PESOS = 1_000_000;

/** Lo que escribe admin. Pesos que entraron ese día por cada forma. */
export type CorreccionCapturada = Record<FormaDePago, number> & {
  motivo: string;
  /** Qué pasó con lo que falta para lo que registró la caja. */
  diferencia?: Pick<DiferenciaVenta, "tipo" | "forma">;
  /** A qué cuenta entró la transferencia, si hay dos. */
  cuentaTransferencia?: CuentaTransferenciaVenta;
};

export type PlanCorreccion =
  | { error: string }
  | { error: null; ahora: CobroDeVenta; diferencia?: DiferenciaVenta };

type VentaCorregible = CobroDeVenta & Partial<Pick<Venta, "correcciones">>;

/** Pesos a centavos; vacío, negativo o no numérico = 0. */
function cent(x: unknown): number {
  const n = Number(x);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

/** Los campos de cobro de una venta, tal como están. */
export function cobroDeVenta(v: CobroDeVenta): CobroDeVenta {
  return {
    montoCobro: v.montoCobro,
    montoPago: v.montoPago,
    cambio: v.cambio,
    movimiento: v.movimiento,
    ...(v.datosPagoDividido ? { datosPagoDividido: v.datosPagoDividido } : {}),
    ...(v.comicion !== undefined ? { comicion: v.comicion } : {}),
    ...(v.statusComision !== undefined ? { statusComision: v.statusComision } : {}),
    ...(v.cuentaTransferencia ? { cuentaTransferencia: v.cuentaTransferencia } : {}),
  };
}

/** Lo que registró la caja, se haya corregido después o no. */
export function cobroRegistrado(v: VentaCorregible): CobroDeVenta {
  return v.correcciones?.[0]?.antes ?? cobroDeVenta(v);
}

/** La corrección que vale: la última. */
export function ultimaCorreccion(
  v: Partial<Pick<Venta, "correcciones">>,
): CorreccionVenta | null {
  const c = v.correcciones ?? [];
  return c[c.length - 1] ?? null;
}

/** Lo que registró la caja y hoy la venta dice que no entró ese día. */
export function diferenciaDeVenta(v: Partial<Pick<Venta, "correcciones">>): DiferenciaVenta | null {
  return ultimaCorreccion(v)?.diferencia ?? null;
}

const mismasPartes = (a: CobroDeVenta, partes: Record<FormaDePago, number>): boolean => {
  const p = partesDePago(a);
  return FORMAS_DE_PAGO.every((f) => cent(p[f]) === partes[f]);
};

const mismaDiferencia = (a: DiferenciaVenta | null, b: DiferenciaVenta | undefined): boolean =>
  (a?.tipo ?? "") === (b?.tipo ?? "") &&
  (a?.forma ?? "") === (b?.forma ?? "") &&
  cent(a?.monto) === cent(b?.monto);

/**
 * Cómo queda la venta con lo que escribió admin, o qué le falta. La comisión
 * de la tarjeta se ajusta a lo que quedó en tarjeta; lo recibido y el cambio
 * ya no se saben, así que quedan como pago exacto.
 */
export function planearCorreccion(v: VentaCorregible, c: CorreccionCapturada): PlanCorreccion {
  const partes: Record<FormaDePago, number> = { efectivo: 0, tarjeta: 0, transferencia: 0 };
  for (const f of FORMAS_DE_PAGO) {
    const n = c[f];
    const centavos = typeof n === "number" && Number.isFinite(n) ? Math.round(n * 100) : -1;
    if (centavos < 0 || n > MAXIMO_CORRECCION_PESOS || Math.abs(centavos - n * 100) > 1e-6) {
      return { error: `Revisa lo de ${NOMBRE_FORMA[f].toLowerCase()}` };
    }
    partes[f] = centavos;
  }
  const total = partes.efectivo + partes.tarjeta + partes.transferencia;
  const registrado = cobroRegistrado(v);
  const faltan = cent(registrado.montoCobro) - total;

  let diferencia: DiferenciaVenta | undefined;
  if (faltan > 0) {
    const tipo = c.diferencia?.tipo;
    const monto = String(faltan / 100);
    if (tipo === "error") diferencia = { tipo, monto };
    else if (tipo === "anticipo") {
      const forma = c.diferencia?.forma;
      if (!forma || !FORMAS_DE_PAGO.includes(forma)) {
        return { error: "Elige cómo pagaron el anticipo" };
      }
      diferencia = { tipo, monto, forma };
    } else return { error: `Elige qué pasó con los ${pesosExactos(faltan / 100)} que faltan` };
  }

  const cuenta =
    partes.transferencia > 0
      ? (c.cuentaTransferencia ?? v.cuentaTransferencia ?? registrado.cuentaTransferencia)
      : undefined;
  const mismaCuenta = (x: CobroDeVenta) =>
    partes.transferencia === 0 || (x.cuentaTransferencia?.cual ?? "primaria") === (cuenta?.cual ?? "primaria");
  if (
    mismasPartes(v, partes) &&
    mismaCuenta(v) &&
    mismaDiferencia(diferenciaDeVenta(v), diferencia)
  ) {
    return { error: "No has cambiado nada" };
  }

  const motivo = typeof c.motivo === "string" ? c.motivo.trim() : "";
  if (motivo.length < MOTIVO_MINIMO) return { error: "Escribe por qué la corriges" };
  if (motivo.length > MOTIVO_MAXIMO) {
    return { error: `El motivo no puede pasar de ${MOTIVO_MAXIMO} letras` };
  }

  // De vuelta a lo que registró la caja: queda tal cual, con su cambio.
  if (!diferencia && mismasPartes(registrado, partes) && mismaCuenta(registrado)) {
    return { error: null, ahora: registrado };
  }

  const usadas = FORMAS_DE_PAGO.filter((f) => partes[f] > 0);
  const movimiento: Venta["movimiento"] =
    usadas.length > 1
      ? "pagoDividido"
      : usadas[0] === "tarjeta"
        ? "pagoTarjeta"
        : usadas[0] === "transferencia"
          ? "pagoTransferencia"
          : usadas[0] === "efectivo" || registrado.movimiento === "pagoDividido"
            ? "pagoEfectivo"
            : registrado.movimiento;

  const tarjetaAntes = cent(partesDePago(registrado).tarjeta);
  const comisionAntes =
    registrado.statusComision === "con comision" ? cent(registrado.comicion) : 0;
  const comision =
    partes.tarjeta === 0 || tarjetaAntes === 0
      ? 0
      : partes.tarjeta === tarjetaAntes
        ? comisionAntes
        : // Como en la caja: la comisión se redondea a pesos.
          Math.round((comisionAntes * partes.tarjeta) / tarjetaAntes / 100) * 100;

  const ahora: CobroDeVenta = {
    montoCobro: String(total / 100),
    montoPago: String((total + comision) / 100),
    cambio: "0",
    movimiento,
    ...(movimiento === "pagoDividido"
      ? {
          datosPagoDividido: {
            efectivo: String(partes.efectivo / 100),
            tarjeta: String(partes.tarjeta / 100),
            transferencia: String(partes.transferencia / 100),
          },
        }
      : {}),
    ...(partes.tarjeta > 0
      ? {
          comicion: String(comision / 100),
          statusComision: comision > 0 ? "con comision" : "sin comision",
        }
      : {}),
    ...(cuenta ? { cuentaTransferencia: cuenta } : {}),
  };
  return { error: null, ahora, ...(diferencia ? { diferencia } : {}) };
}

// ---------- Textos ----------

const CON_FORMA: Record<FormaDePago, string> = {
  efectivo: "en efectivo",
  transferencia: "por transferencia",
  tarjeta: "con tarjeta",
};
/** El orden en que se escriben. */
const ORDEN_TEXTO: readonly FormaDePago[] = ["efectivo", "transferencia", "tarjeta"];

/** «$50 en efectivo» o «$50 en efectivo + $30 por transferencia». */
export function textoCobro(c: CobroDeVenta): string {
  const p = partesDePago(c);
  const partes = ORDEN_TEXTO.filter((f) => p[f] > 0).map(
    (f) => `${pesosExactos(p[f])} ${CON_FORMA[f]}`,
  );
  return partes.length > 0 ? partes.join(" + ") : pesosExactos(Number(c.montoCobro) || 0);
}

/** Lo que cambia en el corte: «$50 menos en efectivo, $50 más por
 *  transferencia». Vacío si sus totales quedan igual. */
export function textoCambioEnCorte(antes: CobroDeVenta, ahora: CobroDeVenta): string {
  const a = partesDePago(antes);
  const b = partesDePago(ahora);
  return ORDEN_TEXTO.map((f) => ({ f, cambio: cent(b[f]) - cent(a[f]) }))
    .filter((x) => x.cambio !== 0)
    .map(
      (x) =>
        `${pesosExactos(Math.abs(x.cambio) / 100)} ${x.cambio < 0 ? "menos" : "más"} ${CON_FORMA[x.f]}`,
    )
    .join(", ");
}

/** Qué pasó con lo que no entró ese día. */
export function textoDiferencia(d: DiferenciaVenta): string {
  const monto = pesosExactos(Number(d.monto) || 0);
  return d.tipo === "anticipo"
    ? `Anticipo de otro día: ${monto} ${CON_FORMA[d.forma ?? "efectivo"]} (no suma aquí)`
    : `No se cobró: ${monto} (error)`;
}

// ---------- Cortes ----------

/**
 * ¿Esa venta cuenta en ese corte? Las de su caja desde que abrió y, si ya
 * cerró, hasta que cerró. Sin fecha legible cuenta en el corte abierto, como
 * en `sumarVentasDeCorte`; en uno cerrado no se sabe, y el servidor tampoco
 * lo toca (`corteDeLaVenta` en functions/lib/correccionVenta.js).
 */
export function ventaEnCorte(
  corte: Pick<Corte, "nodoId" | "fecha_inicio" | "estado"> & Partial<Pick<Corte, "fecha_fin">>,
  v: Pick<Venta, "nodoId"> & Partial<Pick<Venta, "fecha" | "fechaISO">>,
): boolean {
  if (v.nodoId !== corte.nodoId) return false;
  const cerrado = corte.estado === "corte_finalizado";
  const cuando = instanteDeFechaMX(v.fechaISO) ?? instanteDeFechaMX(v.fecha);
  if (cuando === null) return !cerrado;
  const desde = instanteDeFechaMX(corte.fecha_inicio);
  if (desde !== null && cuando < desde) return false;
  if (!cerrado) return true;
  // `fecha_fin` no trae milisegundos: se cuenta ese segundo completo.
  const hasta = instanteDeFechaMX(corte.fecha_fin);
  return hasta !== null && cuando < hasta + 1000;
}

/** Las ventas corregidas que cuentan en ese corte, por hora. */
export function corregidasDeCorte<V extends Venta>(
  corte: Parameters<typeof ventaEnCorte>[0],
  ventas: readonly V[],
): V[] {
  return ventas
    .filter((v) => (v.correcciones?.length ?? 0) > 0 && ventaEnCorte(corte, v))
    .sort((a, b) => (a.fechaISO ?? "").localeCompare(b.fechaISO ?? ""));
}
