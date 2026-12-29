"use strict";
// ============================================================
// Clientes de la caja de mayoreo — lógica pura del servidor
// ============================================================
// El día de México y la validación del registro son copia a mano de
// shared/src/clienteEspecial.ts: si cambias una, cambia la otra (se comparan
// en admin-web/src/lib/__tests__/clienteEspecial.test.ts). Aquí además: cómo
// se suma una compra al historial. Tests: functions/test/clienteEspecial.test.js.

const {normalizarTelefono} = require("./cashbackMayoreo");
const {diferenciaDeVenta} = require("./correccionVenta");
const {esEan13} = require("./puntosSeguridad");

const MAX_NOMBRE = 60;
const OFFSET_MX_MS = 6 * 60 * 60 * 1000;
const DIA_MS = 86400000;
/** Días que se guardan en `porDia`: los 75 del promedio más los 25 que admin
 *  mira hacia atrás para avisar que alguien dejó de ser de valor, y holgura. */
const DIAS_GUARDADOS = 110;

/** "2026-12-28": el día de `ms` en México. */
function diaMX(ms) {
  return new Date(ms - OFFSET_MX_MS).toISOString().slice(0, 10);
}

/** El celular en 10 dígitos (acepta espacios y lada), o null. */
function celular(texto) {
  const digitos = String(texto || "").replace(/\D/g, "");
  return digitos.length >= 10 && digitos.length <= 12 ? normalizarTelefono(digitos) : null;
}

/** Qué está mal en el registro, o null. */
function validarRegistro(r) {
  const nombre = String((r && r.nombre) || "").trim();
  if (!nombre) return "Falta el nombre";
  if (nombre.length > MAX_NOMBRE) return `El nombre no puede pasar de ${MAX_NOMBRE} letras`;
  if (!celular(r && r.telefono)) return "El celular debe tener 10 números";
  const tarjeta = String((r && r.tarjeta) || "").trim();
  if (tarjeta && !esEan13(tarjeta)) return "La tarjeta no es válida (13 números)";
  return null;
}

/** El cliente que se crea al subir una venta con alguien sin registrar (la
 *  invitación al grupo, o un registro sin internet). */
function clienteDeVenta(venta, tel, sucursalId, ventaMs) {
  const nombre = String(venta.clienteEspecial.nombre || "").trim().slice(0, MAX_NOMBRE);
  return Object.assign({
    telefono: tel,
    nombre: nombre || "Sin nombre",
    altaISO: new Date(ventaMs).toISOString(),
    sucursalAlta: sucursalId,
  }, venta.nodoId ? {nodoAlta: String(venta.nodoId)} : {});
}

const positivo = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Los campos del cliente con una compra más: su total, cuántas lleva, lo de
 * ese día y la última. La compra va al día de su fecha, aunque suba después
 * por falta de internet. No toca el objeto recibido.
 */
function sumarCompra(cliente, ventaMs, centavos) {
  const suma = Math.max(0, Math.round(Number(centavos) || 0));
  const porDia = Object.assign({}, cliente.porDia || {});
  const dia = diaMX(ventaMs);
  porDia[dia] = positivo(porDia[dia]) + suma;
  const ultimoDia = Object.keys(porDia).sort().pop();
  const limite = new Date(Date.parse(`${ultimoDia}T00:00:00Z`) - DIAS_GUARDADOS * DIA_MS)
      .toISOString().slice(0, 10);
  for (const d of Object.keys(porDia)) if (d < limite) delete porDia[d];
  const fechaISO = new Date(ventaMs).toISOString();
  const ultima = cliente.ultimaCompraISO;
  return {
    totalCentavos: positivo(cliente.totalCentavos) + suma,
    numCompras: positivo(cliente.numCompras) + 1,
    porDia,
    ultimaCompraISO: ultima && ultima > fechaISO ? ultima : fechaISO,
  };
}

/** Los campos del cliente cuando una compra que ya se le había sumado cambia de
 *  monto (`cambio` en centavos, con signo). Si su día ya no se guarda en
 *  `porDia`, solo se mueve el total. */
function corregirCompra(cliente, compraMs, cambio) {
  const porDia = Object.assign({}, cliente.porDia || {});
  const dia = diaMX(compraMs);
  if (porDia[dia] !== undefined) porDia[dia] = Math.max(0, positivo(porDia[dia]) + cambio);
  return {totalCentavos: Math.max(0, positivo(cliente.totalCentavos) + cambio), porDia};
}

/** Total de una línea como la cobró la caja (`subtotalLinea` en shared). */
function centavosDeLinea(a) {
  const piezas = (Number(a.cantidad) || 0) - (Number(a.aply_3x2) || 0);
  return Math.round(piezas * (Number(a.descuento) || Number(a.precio) || 0) * 100);
}

/** Lo que cuenta para el historial: lo cobrado con dinero, sin las tarjetas
 *  de regalo que se vendieron (igual que el cashback). Si admin corrigió la
 *  venta porque hubo un anticipo, el anticipo también lo compró. */
function centavosDeCompra(venta) {
  const regalo = (Array.isArray(venta.articulos) ? venta.articulos : [])
      .filter((a) => a && a.giftCard)
      .reduce((t, a) => t + centavosDeLinea(a), 0);
  const d = diferenciaDeVenta(venta);
  const anticipo = d && d.tipo === "anticipo" ? Math.round((Number(d.monto) || 0) * 100) : 0;
  return Math.max(0, Math.round((Number(venta.montoCobro) || 0) * 100) + anticipo - regalo);
}

/** Qué se llevó, para que admin lo vea en el historial. */
function articulosDeCompra(venta) {
  return (Array.isArray(venta.articulos) ? venta.articulos : [])
      .filter((a) => a && !a.giftCard)
      .map((a) => Object.assign({
        nombre: String(a.nombrePublico || ""),
        cantidad: Number(a.cantidad) || 0,
        centavos: centavosDeLinea(a),
      }, a.cobroEspecialId ? {cobroEspecialId: String(a.cobroEspecialId)} : {}));
}

module.exports = {
  MAX_NOMBRE,
  DIAS_GUARDADOS,
  diaMX,
  celular,
  validarRegistro,
  clienteDeVenta,
  sumarCompra,
  corregirCompra,
  centavosDeCompra,
  articulosDeCompra,
};
