"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const ce = require("../lib/clienteEspecial");

const MX = (iso) => Date.parse(`${iso}-06:00`);

test("el alta empieza a las 00:00 de México y los meses van del 15 al 14", () => {
  const alta = ce.inicioDiaMX(MX("2026-11-15T17:40:00"));
  assert.equal(alta, MX("2026-11-15T00:00:00"));
  assert.equal(ce.mesDelCliente(alta, MX("2026-12-14T23:59:00")), 0);
  assert.equal(ce.mesDelCliente(alta, MX("2026-12-15T00:00:00")), 1);
  assert.equal(ce.mesDelCliente(alta, MX("2027-03-20T10:00:00")), 4);
  assert.equal(ce.mesDelCliente(alta, MX("2026-11-01T10:00:00")), 0);
});

test("alta un 31: el mes corto empieza el último día", () => {
  const alta = MX("2027-01-31T00:00:00");
  assert.equal(ce.inicioMesCliente(alta, 1), MX("2027-02-28T00:00:00"));
  assert.equal(ce.inicioMesCliente(alta, 2), MX("2027-03-31T00:00:00"));
  assert.equal(ce.mesDelCliente(alta, MX("2027-03-30T12:00:00")), 1);
});

test("primer mes con precio; luego solo si el anterior llegó a $1,000", () => {
  const c = {altaISO: new Date(MX("2026-11-15T00:00:00")).toISOString(), comprasPorMes: {}};
  assert.equal(ce.estadoCliente(c, MX("2026-12-01T12:00:00")).activo, true);
  // Mes 1 sin haber comprado en el mes 0: sin precio.
  assert.equal(ce.estadoCliente(c, MX("2026-12-20T12:00:00")).activo, false);
  c.comprasPorMes = {"0": 100000};
  assert.equal(ce.estadoCliente(c, MX("2026-12-20T12:00:00")).activo, true);
  c.comprasPorMes = {"0": 99999, "1": 120000};
  const e = ce.estadoCliente(c, MX("2026-12-20T12:00:00"));
  assert.equal(e.activo, false);
  assert.equal(e.compradoCentavos, 120000);
  // Lo recupera el mes siguiente.
  assert.equal(ce.estadoCliente(c, MX("2027-01-16T12:00:00")).activo, true);
});

test("sumarCompra va al mes de la fecha de la venta", () => {
  const c = {altaISO: new Date(MX("2026-11-15T00:00:00")).toISOString(),
    comprasPorMes: {"0": 50000}};
  const r = ce.sumarCompra(c, MX("2026-12-10T09:00:00"), 25050);
  assert.equal(r.mes, 0);
  assert.deepEqual(r.comprasPorMes, {"0": 75050});
  assert.deepEqual(c.comprasPorMes, {"0": 50000});
  const r2 = ce.sumarCompra(c, MX("2026-12-15T09:00:00"), 1000);
  assert.deepEqual(r2.comprasPorMes, {"0": 50000, "1": 1000});
});

test("validarRegistro", () => {
  assert.equal(ce.validarRegistro({nombre: "Juan", telefono: "55 1234 5678"}), null);
  assert.equal(ce.validarRegistro({nombre: "", telefono: "5512345678"}), "Falta el nombre");
  assert.equal(ce.validarRegistro({nombre: "Juan", telefono: "551234"}),
      "El teléfono debe tener 10 números");
  assert.equal(ce.validarRegistro({nombre: "Juan", telefono: "5512345678",
    tarjeta: "1234567890123"}), "La tarjeta no es válida (13 números)");
  assert.equal(ce.validarRegistro({nombre: "Juan", telefono: "5512345678",
    tarjeta: "4006381333931"}), null);
});
