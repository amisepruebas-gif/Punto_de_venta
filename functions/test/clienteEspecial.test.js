"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const ce = require("../lib/clienteEspecial");

const MX = (iso) => Date.parse(`${iso}-06:00`);

test("el día es el de México", () => {
  assert.equal(ce.diaMX(MX("2026-12-28T00:00:00")), "2026-12-28");
  assert.equal(ce.diaMX(MX("2026-12-28T23:59:59")), "2026-12-28");
});

test("sumarCompra: total, cuántas, su día y la última", () => {
  const c = {totalCentavos: 50000, numCompras: 1, porDia: {"2026-12-01": 50000},
    ultimaCompraISO: new Date(MX("2026-12-01T10:00:00")).toISOString()};
  const r = ce.sumarCompra(c, MX("2026-12-10T21:30:00"), 25050);
  assert.deepEqual(r, {
    totalCentavos: 75050, numCompras: 2,
    porDia: {"2026-12-01": 50000, "2026-12-10": 25050},
    ultimaCompraISO: new Date(MX("2026-12-10T21:30:00")).toISOString(),
  });
  // Otra el mismo día se junta, y el cliente recibido no cambia.
  assert.equal(ce.sumarCompra(Object.assign({}, c, r), MX("2026-12-10T22:00:00"), 1000)
      .porDia["2026-12-10"], 26050);
  assert.deepEqual(c.porDia, {"2026-12-01": 50000});
});

test("una venta que sube tarde va a su día y no mueve la última compra", () => {
  const c = {totalCentavos: 100, numCompras: 1, porDia: {"2026-12-20": 100},
    ultimaCompraISO: new Date(MX("2026-12-20T10:00:00")).toISOString()};
  const r = ce.sumarCompra(c, MX("2026-12-18T10:00:00"), 300);
  assert.deepEqual(r.porDia, {"2026-12-18": 300, "2026-12-20": 100});
  assert.equal(r.ultimaCompraISO, c.ultimaCompraISO);
});

test("la primera compra de un cliente sin datos", () => {
  const r = ce.sumarCompra({}, MX("2026-12-28T12:00:00"), 0);
  assert.deepEqual([r.totalCentavos, r.numCompras, r.porDia], [0, 1, {"2026-12-28": 0}]);
});

test("porDia guarda solo los días que usa el promedio; el total no se pierde", () => {
  const c = {totalCentavos: 700, porDia: {"2026-01-01": 100, "2026-08-31": 200, "2026-12-01": 400}};
  const r = ce.sumarCompra(c, MX("2026-12-20T10:00:00"), 50);
  // 110 días antes del 20-dic es el 1-sep.
  assert.deepEqual(r.porDia, {"2026-12-01": 400, "2026-12-20": 50});
  assert.equal(r.totalCentavos, 750);
  assert.ok(ce.sumarCompra({porDia: {"2026-09-01": 1}}, MX("2026-12-20T10:00:00"), 1)
      .porDia["2026-09-01"]);
});

test("centavosDeCompra: lo cobrado, sin tarjetas de regalo", () => {
  const regalo = {giftCard: true, cantidad: "1", precio: "200"};
  assert.equal(ce.centavosDeCompra({montoCobro: "350.5", articulos: [{cantidad: "1", precio: "150.5"}, regalo]}), 15050);
  assert.equal(ce.centavosDeCompra({montoCobro: "100", articulos: [regalo]}), 0);
  assert.equal(ce.centavosDeCompra({}), 0);
});

test("articulosDeCompra: qué, cuántas y cuánto; 3x2 y descuento como en la caja", () => {
  assert.deepEqual(ce.articulosDeCompra({articulos: [
    {nombrePublico: "Pines", cantidad: "4", precio: "20", cobroEspecialId: "p1", especialAply: "1"},
    {nombrePublico: "Gorra", cantidad: "3", precio: "100", descuento: "90", aply_3x2: "1"},
    {giftCard: true, nombrePublico: "Regalo", cantidad: "1", precio: "200"},
  ]}), [
    {nombre: "Pines", cantidad: 4, centavos: 8000, cobroEspecialId: "p1"},
    {nombre: "Gorra", cantidad: 3, centavos: 18000},
  ]);
  assert.deepEqual(ce.articulosDeCompra({}), []);
});

test("clienteDeVenta: con lo que anotó el vendedor", () => {
  const ms = MX("2026-12-28T12:00:00");
  assert.deepEqual(
      ce.clienteDeVenta({nodoId: "n1", clienteEspecial: {telefono: "55", nombre: " Ana "}}, "5512345678", "S1", ms),
      {telefono: "5512345678", nombre: "Ana", altaISO: new Date(ms).toISOString(),
        sucursalAlta: "S1", nodoAlta: "n1"});
  const sin = ce.clienteDeVenta({clienteEspecial: {}}, "5512345678", "S1", ms);
  assert.equal(sin.nombre, "Sin nombre");
  assert.equal("nodoAlta" in sin, false);
});

test("validarRegistro", () => {
  assert.equal(ce.validarRegistro({nombre: "Juan", telefono: "55 1234 5678"}), null);
  assert.equal(ce.validarRegistro({nombre: "", telefono: "5512345678"}), "Falta el nombre");
  assert.equal(ce.validarRegistro({nombre: "Juan", telefono: "551234"}),
      "El celular debe tener 10 números");
  assert.equal(ce.validarRegistro({nombre: "Juan", telefono: "5512345678",
    tarjeta: "1234567890123"}), "La tarjeta no es válida (13 números)");
  assert.equal(ce.validarRegistro({nombre: "Juan", telefono: "5512345678",
    tarjeta: "4006381333931"}), null);
});
