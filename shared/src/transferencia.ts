// ============================================================
// Cuentas para cobrar con transferencia
// ============================================================
//
// Son las mismas en todas las tiendas (`Negocio.cuentasTransferencia`). La
// caja muestra la primaria; si falla, el cajero cambia a la secundaria con
// «Segunda cuenta», y la venta guarda a cuál se pagó.

import type {
  CuentaTransferenciaVenta,
  CuentasTransferencia,
  DatosTransferencia,
  Negocio,
  Sucursal,
  Venta,
} from "./schema";

export type CualCuenta = CuentaTransferenciaVenta["cual"];

/** Las dos cuentas con que cobra la caja (null = no hay). */
export type CuentasParaCobrar = {
  primaria: DatosTransferencia | null;
  secundaria: DatosTransferencia | null;
};

/** La cuenta trae CLABE o número: sin eso no sirve para cobrar. */
export function tieneCuenta(
  d: DatosTransferencia | null | undefined,
): d is DatosTransferencia {
  return !!d && typeof d.cuenta === "string" && d.cuenta.trim() !== "";
}

/**
 * Las cuentas con que cobra la caja: las del negocio. Mientras el negocio no
 * las tenga (antes de capturarlas en admin), la que tenía la sucursal hace de
 * primaria, sin secundaria.
 */
export function cuentasParaCobrar(
  negocio: Pick<Negocio, "cuentasTransferencia"> | null | undefined,
  sucursal: Pick<Sucursal, "datosTransferencia"> | null | undefined,
): CuentasParaCobrar {
  const ct = negocio?.cuentasTransferencia;
  if (ct) {
    return {
      primaria: tieneCuenta(ct.primaria) ? ct.primaria : null,
      secundaria: tieneCuenta(ct.secundaria) ? ct.secundaria : null,
    };
  }
  const suya = sucursal?.datosTransferencia;
  return { primaria: tieneCuenta(suya) ? suya : null, secundaria: null };
}

/**
 * La cuenta que enseña la caja: la secundaria si el cajero la pidió y existe;
 * si no, la primaria (o la secundaria, si es la única).
 */
export function cuentaAMostrar(
  cuentas: CuentasParaCobrar,
  usarSecundaria: boolean,
): { cual: CualCuenta; datos: DatosTransferencia } | null {
  if (usarSecundaria && cuentas.secundaria) {
    return { cual: "secundaria", datos: cuentas.secundaria };
  }
  if (cuentas.primaria) return { cual: "primaria", datos: cuentas.primaria };
  if (cuentas.secundaria) {
    return { cual: "secundaria", datos: cuentas.secundaria };
  }
  return null;
}

/** Lo que guarda la venta de la cuenta a la que se pagó. */
export function cuentaDeVenta(c: {
  cual: CualCuenta;
  datos: DatosTransferencia;
}): CuentaTransferenciaVenta {
  return {
    cual: c.cual,
    banco: (c.datos.banco ?? "").trim(),
    cuenta: (c.datos.cuenta ?? "").trim(),
  };
}

/** true si la venta trae transferencia (completa o en un pago dividido). */
export function llevaTransferencia(
  v: Pick<Venta, "movimiento"> & Partial<Pick<Venta, "datosPagoDividido">>,
): boolean {
  return (
    v.movimiento === "pagoTransferencia" ||
    (v.movimiento === "pagoDividido" && Number(v.datosPagoDividido?.transferencia) > 0)
  );
}

/** true si lo que la venta trae de transferencia fue a la segunda cuenta. */
export function pagadaASecundaria(
  v: Pick<Venta, "movimiento"> &
    Partial<Pick<Venta, "cuentaTransferencia" | "datosPagoDividido">>,
): boolean {
  return llevaTransferencia(v) && v.cuentaTransferencia?.cual === "secundaria";
}

/** Los últimos 4 dígitos, para nombrar la cuenta sin enseñarla completa. */
function terminacion(cuenta: string): string {
  const digitos = cuenta.replace(/[\s-]+/g, "");
  return digitos.length > 4 ? `••${digitos.slice(-4)}` : digitos;
}

/** «Segunda cuenta · STP ••5651» o «Cuenta primaria · STP ••5651». */
export function textoCuentaDeVenta(c: CuentaTransferenciaVenta): string {
  const nombre = c.cual === "secundaria" ? "Segunda cuenta" : "Cuenta primaria";
  const detalle = [(c.banco ?? "").trim(), terminacion(c.cuenta ?? "")]
    .filter(Boolean)
    .join(" ");
  return detalle ? `${nombre} · ${detalle}` : nombre;
}

// ---------- Captura en admin ----------

/** Lo que se escribe en el formulario de admin para una cuenta. */
export type CuentaCapturada = {
  banco: string;
  cuenta: string;
  titular: string;
  referencia: string;
};

const VACIA: CuentaCapturada = { banco: "", cuenta: "", titular: "", referencia: "" };

/** El formulario lleno con una cuenta guardada (o vacío). */
export function aCapturada(d: DatosTransferencia | null | undefined): CuentaCapturada {
  if (!d) return { ...VACIA };
  return {
    banco: d.banco ?? "",
    cuenta: d.cuenta ?? "",
    titular: d.titular ?? "",
    referencia: d.referencia ?? "",
  };
}

function sinEspacios(s: string): string {
  return s.replace(/[\s-]+/g, "");
}

function algoEscrito(c: CuentaCapturada): boolean {
  return [c.banco, c.cuenta, c.titular, c.referencia].some((s) => s.trim() !== "");
}

/**
 * Qué está mal en lo capturado, o null si se puede guardar. Las dos vacías
 * se puede (la caja dirá que no hay cuenta).
 */
export function errorCuentasCapturadas(
  primaria: CuentaCapturada,
  secundaria: CuentaCapturada,
): string | null {
  const revisar = (c: CuentaCapturada, nombre: string): string | null => {
    if (!algoEscrito(c)) return null;
    const numero = sinEspacios(c.cuenta);
    if (!numero) return `Falta la CLABE o número de la ${nombre}.`;
    if (!/^\d+$/.test(numero)) return `La CLABE de la ${nombre} lleva solo números.`;
    if (numero.length < 10 || numero.length > 18) {
      return `La CLABE de la ${nombre} debe tener de 10 a 18 números (la CLABE tiene 18).`;
    }
    if (!c.banco.trim()) return `Falta el banco de la ${nombre}.`;
    return null;
  };
  const e1 = revisar(primaria, "cuenta primaria");
  if (e1) return e1;
  const e2 = revisar(secundaria, "segunda cuenta");
  if (e2) return e2;
  if (algoEscrito(secundaria) && !algoEscrito(primaria)) {
    return "Primero captura la cuenta primaria.";
  }
  if (
    algoEscrito(secundaria) &&
    sinEspacios(primaria.cuenta) === sinEspacios(secundaria.cuenta)
  ) {
    return "La segunda cuenta es igual a la primaria.";
  }
  return null;
}

/** Lo que se guarda en el negocio (sin campos vacíos). Validar antes con
 *  `errorCuentasCapturadas`. */
export function armarCuentasTransferencia(
  primaria: CuentaCapturada,
  secundaria: CuentaCapturada,
): CuentasTransferencia {
  const armar = (c: CuentaCapturada): DatosTransferencia | null => {
    if (!algoEscrito(c)) return null;
    const d: DatosTransferencia = {
      banco: c.banco.trim(),
      cuenta: c.cuenta.trim(),
      titular: c.titular.trim(),
    };
    if (c.referencia.trim()) d.referencia = c.referencia.trim();
    return d;
  };
  const out: CuentasTransferencia = {};
  const p = armar(primaria);
  const s = armar(secundaria);
  if (p) out.primaria = p;
  if (s) out.secundaria = s;
  return out;
}
