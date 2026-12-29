"use strict";
// ============================================================
// Corrección del total de una venta — lógica pura del servidor
// ============================================================
// `planearCorreccion` es copia a mano de shared/src/correccionVenta.ts: si
// cambias una, cambia la otra (se comparan en
// admin-web/src/lib/__tests__/correccionVenta.test.ts). Aquí además: cómo se
// corrigen los totales de un corte que ya había cerrado.
// Tests: functions/test/correccionVenta.test.js.

const FORMAS = ["efectivo", "tarjeta", "transferencia"];
const MOTIVO_MINIMO = 3;
const MOTIVO_MAXIMO = 200;
const MAXIMO_PESOS = 1000000;
/** Lo que una corrección cambia en la venta. */
const CAMPOS_COBRO = [
  "montoCobro", "montoPago", "cambio", "movimiento",
  "datosPagoDividido", "comicion", "statusComision", "cuentaTransferencia",
];

/** Pesos a centavos; vacío, negativo o no numérico = 0. */
function cent(x) {
  const n = Number(x);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

/** "$50" o "$12.50". */
function pesos(centavos) {
  const n = centavos / 100;
  return `$${n.toLocaleString("es-MX", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Los campos de cobro de una venta, tal como están. */
function cobroDeVenta(v) {
  const c = {};
  for (const k of CAMPOS_COBRO) if (v[k] !== undefined && v[k] !== null) c[k] = v[k];
  return c;
}

const correccionesDe = (v) => (Array.isArray(v.correcciones) ? v.correcciones : []);

/** Lo que registró la caja, se haya corregido después o no. */
function cobroRegistrado(v) {
  const primera = correccionesDe(v)[0];
  return (primera && primera.antes) || cobroDeVenta(v);
}

/** Lo que registró la caja y hoy la venta dice que no entró ese día, o null. */
function diferenciaDeVenta(v) {
  const ultima = correccionesDe(v).slice(-1)[0];
  return (ultima && ultima.diferencia) || null;
}

/** Centavos de `montoCobro` que entraron por cada forma (sin comisión); de la
 *  transferencia, los que fueron a la segunda cuenta. Copia de `partesDePago`
 *  en shared/src/pagoDividido.ts. */
function partesDePago(c) {
  const p = {efectivo: 0, tarjeta: 0, transferencia: 0, transferenciaSecundaria: 0};
  if (c.movimiento === "pagoEfectivo") p.efectivo = cent(c.montoCobro);
  else if (c.movimiento === "pagoTarjeta") p.tarjeta = cent(c.montoCobro);
  else if (c.movimiento === "pagoTransferencia") p.transferencia = cent(c.montoCobro);
  else if (c.movimiento === "pagoDividido" && c.datosPagoDividido) {
    for (const f of FORMAS) p[f] = cent(c.datosPagoDividido[f]);
  }
  if (c.cuentaTransferencia && c.cuentaTransferencia.cual === "secundaria") {
    p.transferenciaSecundaria = p.transferencia;
  }
  return p;
}

const mismasPartes = (cobro, partes) => {
  const p = partesDePago(cobro);
  return FORMAS.every((f) => p[f] === partes[f]);
};

const mismaDiferencia = (a, b) =>
  ((a && a.tipo) || "") === ((b && b.tipo) || "") &&
  ((a && a.forma) || "") === ((b && b.forma) || "") &&
  cent(a && a.monto) === cent(b && b.monto);

const cualCuenta = (cuenta) => (cuenta && cuenta.cual) || "primaria";

/** La cuenta que mandó admin, solo con lo que guarda la venta; o undefined. */
function cuentaLimpia(c) {
  if (!c || (c.cual !== "primaria" && c.cual !== "secundaria")) return undefined;
  const texto = (x) => (typeof x === "string" ? x.trim().slice(0, 80) : "");
  return {cual: c.cual, banco: texto(c.banco), cuenta: texto(c.cuenta)};
}

/**
 * Cómo queda la venta con lo que escribió admin: `{error: null, ahora,
 * diferencia?}`, o `{error}` con lo que le falta.
 */
function planearCorreccion(v, c) {
  const partes = {efectivo: 0, tarjeta: 0, transferencia: 0};
  for (const f of FORMAS) {
    const n = c[f];
    const centavos = typeof n === "number" && Number.isFinite(n) ? Math.round(n * 100) : -1;
    if (centavos < 0 || n > MAXIMO_PESOS || Math.abs(centavos - n * 100) > 1e-6) {
      return {error: `Revisa lo de ${f}`};
    }
    partes[f] = centavos;
  }
  const total = partes.efectivo + partes.tarjeta + partes.transferencia;
  const registrado = cobroRegistrado(v);
  const faltan = cent(registrado.montoCobro) - total;

  let diferencia;
  if (faltan > 0) {
    const tipo = c.diferencia && c.diferencia.tipo;
    const monto = String(faltan / 100);
    if (tipo === "error") {
      diferencia = {tipo, monto};
    } else if (tipo === "anticipo") {
      const forma = c.diferencia.forma;
      if (!FORMAS.includes(forma)) return {error: "Elige cómo pagaron el anticipo"};
      diferencia = {tipo, monto, forma};
    } else {
      return {error: `Elige qué pasó con los ${pesos(faltan)} que faltan`};
    }
  }

  const cuenta = partes.transferencia > 0 ?
    cuentaLimpia(c.cuentaTransferencia) || v.cuentaTransferencia ||
      registrado.cuentaTransferencia || undefined :
    undefined;
  const mismaCuenta = (x) =>
    partes.transferencia === 0 || cualCuenta(x.cuentaTransferencia) === cualCuenta(cuenta);
  if (mismasPartes(v, partes) && mismaCuenta(v) &&
      mismaDiferencia(diferenciaDeVenta(v), diferencia)) {
    return {error: "No has cambiado nada"};
  }

  const motivo = typeof c.motivo === "string" ? c.motivo.trim() : "";
  if (motivo.length < MOTIVO_MINIMO) return {error: "Escribe por qué la corriges"};
  if (motivo.length > MOTIVO_MAXIMO) {
    return {error: `El motivo no puede pasar de ${MOTIVO_MAXIMO} letras`};
  }

  // De vuelta a lo que registró la caja: queda tal cual, con su cambio.
  if (!diferencia && mismasPartes(registrado, partes) && mismaCuenta(registrado)) {
    return {error: null, ahora: registrado};
  }

  const usadas = FORMAS.filter((f) => partes[f] > 0);
  let movimiento;
  if (usadas.length > 1) movimiento = "pagoDividido";
  else if (usadas[0] === "tarjeta") movimiento = "pagoTarjeta";
  else if (usadas[0] === "transferencia") movimiento = "pagoTransferencia";
  else if (usadas[0] === "efectivo" || registrado.movimiento === "pagoDividido") {
    movimiento = "pagoEfectivo";
  } else movimiento = registrado.movimiento;

  const tarjetaAntes = partesDePago(registrado).tarjeta;
  const comisionAntes = registrado.statusComision === "con comision" ? cent(registrado.comicion) : 0;
  let comision = 0;
  if (partes.tarjeta > 0 && tarjetaAntes > 0) {
    comision = partes.tarjeta === tarjetaAntes ? comisionAntes :
      // Como en la caja: la comisión se redondea a pesos.
      Math.round((comisionAntes * partes.tarjeta) / tarjetaAntes / 100) * 100;
  }

  const ahora = {
    montoCobro: String(total / 100),
    montoPago: String((total + comision) / 100),
    cambio: "0",
    movimiento,
  };
  if (movimiento === "pagoDividido") {
    ahora.datosPagoDividido = {
      efectivo: String(partes.efectivo / 100),
      tarjeta: String(partes.tarjeta / 100),
      transferencia: String(partes.transferencia / 100),
    };
  }
  if (partes.tarjeta > 0) {
    ahora.comicion = String(comision / 100);
    ahora.statusComision = comision > 0 ? "con comision" : "sin comision";
  }
  if (cuenta) ahora.cuentaTransferencia = cuenta;
  return diferencia ? {error: null, ahora, diferencia} : {error: null, ahora};
}

// ---------- Cortes ----------

/** "2026-12-28 17:05:09" con dos dígitos en todo, para comparar como texto; o
 *  null. La venta y el corte los escribe la misma tablet con su reloj, los dos
 *  en hora de México. */
function fechaComparable(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(s || "").trim());
  if (!m) return null;
  const dos = (x) => String(x || "0").padStart(2, "0");
  return `${m[1]}-${dos(m[2])}-${dos(m[3])} ${dos(m[4])}:${m[5]}:${dos(m[6])}`;
}

/** Si la venta es de ese corte, cómo está: "abierto" (la caja la sumará al
 *  cerrarlo) o "cerrado" (ya la sumó). `null` si no es de ese corte. */
function corteDeLaVenta(corte, venta) {
  if (corte.nodoId !== venta.nodoId) return null;
  const cuando = fechaComparable(venta.fecha);
  const desde = fechaComparable(corte.fecha_inicio);
  if (!cuando || !desde || cuando < desde) return null;
  if (corte.estado !== "corte_finalizado") return "abierto";
  const hasta = fechaComparable(corte.fecha_fin);
  return hasta && cuando <= hasta ? "cerrado" : null;
}

/**
 * Los campos de un corte cerrado cuando una de sus ventas pasa de `antes` a
 * `ahora`: sus totales con el cambio y, la primera vez, lo que decían al
 * cerrar. Los totales de un corte van en pesos cerrados, como los guarda la
 * caja. Se mueven solo por el cambio (no se vuelven a sumar las ventas): así
 * un corte viejo, que sumó otra app, no cambia en nada más. `null` si algún
 * total quedaría en negativo: ese corte no traía la venta.
 */
function corteCorregido(corte, antes, ahora) {
  const a = partesDePago(antes);
  const b = partesDePago(ahora);
  const mover = (campo, centavos) =>
    String(Math.round((Number(corte[campo]) || 0) + centavos / 100) || 0);
  const totales = {
    totalEfectivo: mover("totalEfectivo", b.efectivo - a.efectivo),
    totalTransferencia: mover("totalTransferencia", b.transferencia - a.transferencia),
    totalTransferenciaSecundaria: mover("totalTransferenciaSecundaria",
        b.transferenciaSecundaria - a.transferenciaSecundaria),
    totalTarjeta: mover("totalTarjeta", b.tarjeta - a.tarjeta),
    totalGeneral: mover("totalGeneral", cent(ahora.montoCobro) - cent(antes.montoCobro)),
  };
  if (Object.values(totales).some((t) => Number(t) < 0)) return null;
  if (corte.alCerrar) return totales;
  const alCerrar = {};
  for (const k of Object.keys(totales)) alCerrar[k] = String(corte[k] === undefined ? "0" : corte[k]);
  return Object.assign(totales, {alCerrar});
}

module.exports = {
  CAMPOS_COBRO,
  cobroDeVenta,
  cobroRegistrado,
  diferenciaDeVenta,
  planearCorreccion,
  corteDeLaVenta,
  corteCorregido,
};
