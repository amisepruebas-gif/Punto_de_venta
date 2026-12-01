"use strict";
// ============================================================
// Clientes con precio especial — lógica pura del servidor
// ============================================================
// Copia a mano de shared/src/clienteEspecial.ts (meses desde el alta, estado
// y validación del registro): si cambias una, cambia la otra. Aquí además:
// a qué mes se suma una compra. Tests: functions/test/clienteEspecial.test.js
// y la comparación en admin-web/src/lib/__tests__/clienteEspecial.test.ts.

const {normalizarTelefono, sumarVigencia} = require("./cashbackMayoreo");
const {esEan13} = require("./puntosSeguridad");

/** $1,000 al mes, en centavos, para conservar el precio especial. */
const MINIMO_MES_CENTAVOS = 100000;
const MAX_NOMBRE = 60;
const OFFSET_MX_MS = 6 * 60 * 60 * 1000;
const DIA_MS = 86400000;

/** 00:00 (México) del día de `ms`. */
function inicioDiaMX(ms) {
  return Math.floor((ms - OFFSET_MX_MS) / DIA_MS) * DIA_MS + OFFSET_MX_MS;
}

/** Inicio del mes `k` del cliente (k = 0 es el del registro). */
function inicioMesCliente(altaMs, k) {
  return sumarVigencia(altaMs, {cantidad: k, unidad: "meses"});
}

/** Número de mes del cliente en el que cae `ms` (0 si es antes del alta). */
function mesDelCliente(altaMs, ms) {
  if (!(ms >= altaMs)) return 0;
  const a = new Date(altaMs - OFFSET_MX_MS);
  const f = new Date(ms - OFFSET_MX_MS);
  let k = Math.max(0,
      (f.getUTCFullYear() - a.getUTCFullYear()) * 12 + (f.getUTCMonth() - a.getUTCMonth()));
  while (k > 0 && inicioMesCliente(altaMs, k) > ms) k--;
  while (inicioMesCliente(altaMs, k + 1) <= ms) k++;
  return k;
}

/** Lo comprado en el mes `mes`, en centavos. */
function compradoEnMes(cliente, mes) {
  const v = cliente && cliente.comprasPorMes ? cliente.comprasPorMes[String(mes)] : undefined;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** Mes en curso y si tiene precio especial (el primer mes sí; luego, si el
 *  mes anterior compró $1,000 o más). */
function estadoCliente(cliente, ahoraMs) {
  const alta = Date.parse(cliente && cliente.altaISO);
  const altaMs = Number.isFinite(alta) ? alta : ahoraMs;
  const mes = mesDelCliente(altaMs, ahoraMs);
  const comprado = compradoEnMes(cliente, mes);
  const anterior = mes > 0 ? compradoEnMes(cliente, mes - 1) : null;
  return {
    mes,
    inicioMs: inicioMesCliente(altaMs, mes),
    finMs: inicioMesCliente(altaMs, mes + 1),
    compradoCentavos: comprado,
    compradoAnteriorCentavos: anterior,
    activo: anterior === null || anterior >= MINIMO_MES_CENTAVOS,
    faltaCentavos: Math.max(0, MINIMO_MES_CENTAVOS - comprado),
  };
}

/** Qué está mal en el registro, o null. */
function validarRegistro(r) {
  const nombre = String((r && r.nombre) || "").trim();
  if (!nombre) return "Falta el nombre";
  if (nombre.length > MAX_NOMBRE) return `El nombre no puede pasar de ${MAX_NOMBRE} letras`;
  const digitos = String((r && r.telefono) || "").replace(/\D/g, "");
  if (digitos.length < 10 || digitos.length > 12 || !normalizarTelefono(digitos)) {
    return "El teléfono debe tener 10 números";
  }
  const tarjeta = String((r && r.tarjeta) || "").trim();
  if (tarjeta && !esEan13(tarjeta)) return "La tarjeta no es válida (13 números)";
  return null;
}

/**
 * Suma una compra al mes que le toca por su fecha. Devuelve el mes y el mapa
 * nuevo de compras (sin tocar el del cliente).
 */
function sumarCompra(cliente, ventaMs, centavos) {
  const alta = Date.parse(cliente && cliente.altaISO);
  const altaMs = Number.isFinite(alta) ? alta : ventaMs;
  const mes = mesDelCliente(altaMs, ventaMs);
  const compras = Object.assign({}, (cliente && cliente.comprasPorMes) || {});
  const suma = Math.max(0, Math.round(Number(centavos) || 0));
  compras[String(mes)] = compradoEnMes({comprasPorMes: compras}, mes) + suma;
  return {mes, comprasPorMes: compras};
}

module.exports = {
  MINIMO_MES_CENTAVOS,
  MAX_NOMBRE,
  inicioDiaMX,
  inicioMesCliente,
  mesDelCliente,
  compradoEnMes,
  estadoCliente,
  validarRegistro,
  sumarCompra,
};
