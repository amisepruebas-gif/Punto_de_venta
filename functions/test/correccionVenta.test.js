"use strict";
// Tests de la corrección del total de una venta. Correr con: npm test
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  planearCorreccion,
  cobroDeVenta,
  cobroRegistrado,
  corteDeLaVenta,
  corteCorregido,
} = require("../lib/correccionVenta");
const {centavosDeCompra, corregirCompra, sumarCompra} = require("../lib/clienteEspecial");

/** Venta de $100 en efectivo, pagada con un billete de $200. */
const venta = (extra = {}) => ({
  ventaId: "v1", nodoId: "caja1", fecha: "2026-12-28 13:05:09",
  montoCobro: "100", montoPago: "200", cambio: "100", movimiento: "pagoEfectivo",
  articulos: [{id: "00000000", cantidad: "1", precio: "100", nombrePublico: "Pedido"}],
  ...extra,
});
const captura = (extra = {}) => ({
  efectivo: 0, tarjeta: 0, transferencia: 0, motivo: "Ya habían dado anticipo", ...extra,
});
/** La venta ya corregida con ese plan (como la deja la function). */
const aplicar = (v, c, id = "c1") => {
  const p = planearCorreccion(v, c);
  assert.equal(p.error, null);
  const correccion = {id, motivo: c.motivo, antes: cobroDeVenta(v), ahora: p.ahora};
  if (p.diferencia) correccion.diferencia = p.diferencia;
  const limpia = {...v};
  for (const k of ["datosPagoDividido", "comicion", "statusComision", "cuentaTransferencia"]) delete limpia[k];
  return {...limpia, ...p.ahora, corregida: true, correcciones: [...(v.correcciones || []), correccion]};
};
const ANTICIPO = {diferencia: {tipo: "anticipo", forma: "transferencia"}};

test("anticipo por transferencia: queda lo que entró en efectivo", () => {
  assert.deepEqual(planearCorreccion(venta(), captura({efectivo: 50, ...ANTICIPO})), {
    error: null,
    ahora: {montoCobro: "50", montoPago: "50", cambio: "0", movimiento: "pagoEfectivo"},
    diferencia: {tipo: "anticipo", monto: "50", forma: "transferencia"},
  });
});

test("lo de otra forma ese mismo día pasa a pago dividido, sin diferencia", () => {
  assert.deepEqual(planearCorreccion(venta(), captura({efectivo: 50, transferencia: 50})), {
    error: null,
    ahora: {
      montoCobro: "100", montoPago: "100", cambio: "0", movimiento: "pagoDividido",
      datosPagoDividido: {efectivo: "50", tarjeta: "0", transferencia: "50"},
    },
  });
});

test("pide lo que falta, en orden", () => {
  const error = (c, v = venta()) => planearCorreccion(v, captura(c)).error;
  assert.equal(error({efectivo: -1}), "Revisa lo de efectivo");
  assert.equal(error({efectivo: NaN}), "Revisa lo de efectivo");
  assert.equal(error({tarjeta: "50"}), "Revisa lo de tarjeta");
  assert.equal(error({transferencia: 10.005}), "Revisa lo de transferencia");
  assert.equal(error({efectivo: 1000001}), "Revisa lo de efectivo");
  assert.equal(error({efectivo: 50}), "Elige qué pasó con los $50 que faltan");
  assert.equal(error({efectivo: 50, diferencia: {tipo: "otro"}}), "Elige qué pasó con los $50 que faltan");
  assert.equal(error({efectivo: 50, diferencia: {tipo: "anticipo"}}), "Elige cómo pagaron el anticipo");
  assert.equal(error({efectivo: 100}), "No has cambiado nada");
  assert.equal(error({efectivo: 120, motivo: "  a "}), "Escribe por qué la corriges");
  assert.equal(error({efectivo: 120, motivo: "a".repeat(201)}), "El motivo no puede pasar de 200 letras");
  assert.equal(error({efectivo: 120, motivo: undefined}), "Escribe por qué la corriges");
});

test("la caja registró de menos: sube y no hay diferencia que explicar", () => {
  const p = planearCorreccion(venta(), captura({efectivo: 150, ...ANTICIPO}));
  assert.equal(p.ahora.montoCobro, "150");
  assert.equal(p.diferencia, undefined);
});

test("nada entró ese día: todo fue anticipo, o la venta fue un error", () => {
  const p = planearCorreccion(venta(), captura(ANTICIPO));
  assert.deepEqual(p.ahora, {montoCobro: "0", montoPago: "0", cambio: "0", movimiento: "pagoEfectivo"});
  assert.equal(p.diferencia.monto, "100");
  const div = venta({movimiento: "pagoDividido", datosPagoDividido: {efectivo: "60", tarjeta: "0", transferencia: "40"}});
  assert.equal(planearCorreccion(div, captura({diferencia: {tipo: "error"}})).ahora.movimiento, "pagoEfectivo");
  const tr = venta({movimiento: "pagoTransferencia"});
  assert.equal(planearCorreccion(tr, captura({diferencia: {tipo: "error"}})).ahora.movimiento, "pagoTransferencia");
});

test("la segunda corrección se compara con lo que registró la caja", () => {
  const una = aplicar(venta(), captura({efectivo: 50, ...ANTICIPO}));
  assert.deepEqual(cobroRegistrado(una), {montoCobro: "100", montoPago: "200", cambio: "100", movimiento: "pagoEfectivo"});
  const p = planearCorreccion(una, captura({efectivo: 40, ...ANTICIPO}));
  assert.equal(p.diferencia.monto, "60");
  assert.equal(planearCorreccion(una, captura({efectivo: 50, ...ANTICIPO})).error, "No has cambiado nada");
  // Mismo monto, pero era un error y no un anticipo: sí es un cambio.
  assert.equal(planearCorreccion(una, captura({efectivo: 50, diferencia: {tipo: "error"}})).error, null);
});

test("volver a lo que registró la caja la deja como estaba, con su cambio", () => {
  const una = aplicar(venta(), captura({efectivo: 50, ...ANTICIPO}));
  const dos = aplicar(una, captura({efectivo: 100, motivo: "Me equivoqué"}), "c2");
  assert.deepEqual(cobroDeVenta(dos), cobroDeVenta(venta()));
  assert.equal(dos.correcciones.length, 2);
  assert.equal(centavosDeCompra(dos), 10000);
});

test("la comisión sigue a lo que quedó en tarjeta", () => {
  const v = venta({movimiento: "pagoTarjeta", montoCobro: "1000", montoPago: "1036", cambio: "0", comicion: "36", statusComision: "con comision"});
  const mitad = planearCorreccion(v, captura({tarjeta: 500, ...ANTICIPO})).ahora;
  assert.deepEqual([mitad.montoPago, mitad.comicion, mitad.statusComision], ["518", "18", "con comision"]);
  const nada = planearCorreccion(v, captura({efectivo: 1000})).ahora;
  assert.deepEqual([nada.montoPago, nada.comicion, nada.statusComision], ["1000", undefined, undefined]);
  const igual = planearCorreccion(v, captura({tarjeta: 1000, efectivo: 200})).ahora;
  assert.deepEqual([igual.montoPago, igual.comicion], ["1236", "36"]);
  const nueva = planearCorreccion(venta(), captura({tarjeta: 100})).ahora;
  assert.deepEqual([nueva.montoPago, nueva.comicion, nueva.statusComision], ["100", "0", "sin comision"]);
});

test("la transferencia guarda su cuenta, limpia, y se quita si ya no hay", () => {
  const cuenta = {cual: "secundaria", banco: " BBVA ", cuenta: "0121", otro: "x"};
  const p = planearCorreccion(venta(), captura({transferencia: 100, cuentaTransferencia: cuenta}));
  assert.deepEqual(p.ahora.cuentaTransferencia, {cual: "secundaria", banco: "BBVA", cuenta: "0121"});
  assert.equal(planearCorreccion(venta(), captura({transferencia: 100, cuentaTransferencia: {cual: "otra"}})).ahora.cuentaTransferencia, undefined);
  const deTr = venta({movimiento: "pagoTransferencia", cuentaTransferencia: {cual: "secundaria", banco: "BBVA", cuenta: "0121"}});
  assert.equal(planearCorreccion(deTr, captura({transferencia: 60, ...ANTICIPO})).ahora.cuentaTransferencia.cual, "secundaria");
  assert.equal(planearCorreccion(deTr, captura({efectivo: 100})).ahora.cuentaTransferencia, undefined);
  // Solo cambiar de cuenta también es una corrección.
  assert.equal(planearCorreccion(deTr, captura({transferencia: 100, cuentaTransferencia: {cual: "primaria", banco: "STP", cuenta: "1"}})).error, null);
});

const CORTE = {
  estado: "corte_finalizado", nodoId: "caja1",
  fecha_inicio: "2026-12-28 10:00:00", fecha_fin: "2026-12-28 18:30:00",
  totalEfectivo: "743", totalTransferencia: "200", totalTarjeta: "0", totalGeneral: "943",
};

test("sabe de qué corte es la venta y si ya cerró", () => {
  const de = (corte, v = {}) => corteDeLaVenta({...CORTE, ...corte}, venta(v));
  assert.equal(de({}), "cerrado");
  assert.equal(de({estado: "corte_enCurso", fecha_fin: undefined}), "abierto");
  assert.equal(de({}, {nodoId: "caja2"}), null);
  assert.equal(de({}, {fecha: "2026-12-28 09:59:59"}), null);
  assert.equal(de({estado: "corte_enCurso"}, {fecha: "2026-12-28 09:59:59"}), null);
  assert.equal(de({}, {fecha: "2026-12-28 10:00:00"}), "cerrado");
  assert.equal(de({}, {fecha: "2026-12-28 18:30:00"}), "cerrado");
  assert.equal(de({}, {fecha: "2026-12-28 18:30:01"}), null);
  assert.equal(de({estado: "corte_enCurso"}, {fecha: "2026-12-28 23:59:59"}), "abierto");
  assert.equal(de({}, {fecha: "2026-12-28 9:05:00"}), null);
  assert.equal(de({}, {fecha: "28 dic 2026"}), null);
  assert.equal(de({fecha_fin: undefined}), null);
  // Cerrado pasada la medianoche.
  assert.equal(de({fecha_fin: "2026-12-29 00:10:00"}, {fecha: "2026-12-28 23:58:00"}), "cerrado");
});

test("el corte cerrado cambia solo en lo corregido y recuerda lo que decía", () => {
  const antes = cobroDeVenta(venta());
  const {ahora} = planearCorreccion(venta(), captura({efectivo: 50, ...ANTICIPO}));
  const uno = corteCorregido(CORTE, antes, ahora);
  assert.deepEqual(uno, {
    totalEfectivo: "693", totalTransferencia: "200", totalTransferenciaSecundaria: "0", totalTarjeta: "0", totalGeneral: "893",
    alCerrar: {totalEfectivo: "743", totalTransferencia: "200", totalTransferenciaSecundaria: "0", totalTarjeta: "0", totalGeneral: "943"},
  });
  // Otra corrección no pisa lo que decía al cerrar.
  const dos = corteCorregido({...CORTE, ...uno}, ahora, antes);
  assert.equal(dos.totalEfectivo, "743");
  assert.equal(dos.alCerrar, undefined);
});

test("mueve de efectivo a la segunda cuenta sin cambiar el total", () => {
  const {ahora} = planearCorreccion(venta(), captura({
    efectivo: 50, transferencia: 50, cuentaTransferencia: {cual: "secundaria", banco: "BBVA", cuenta: "1"},
  }));
  const c = corteCorregido(CORTE, cobroDeVenta(venta()), ahora);
  assert.deepEqual([c.totalEfectivo, c.totalTransferencia, c.totalTransferenciaSecundaria, c.totalGeneral], ["693", "250", "50", "943"]);
});

test("un corte que no traía la venta no se toca", () => {
  const {ahora} = planearCorreccion(venta(), captura({efectivo: 50, ...ANTICIPO}));
  assert.equal(corteCorregido({...CORTE, totalEfectivo: "0", totalGeneral: "0"}, cobroDeVenta(venta()), ahora), null);
});

test("historial del cliente: el anticipo sí lo compró; un error no", () => {
  const conAnticipo = aplicar(venta(), captura({efectivo: 50, ...ANTICIPO}));
  assert.equal(centavosDeCompra(venta()), 10000);
  assert.equal(centavosDeCompra(conAnticipo), 10000);
  assert.equal(centavosDeCompra(aplicar(venta(), captura({efectivo: 50, diferencia: {tipo: "error"}}))), 5000);
  assert.equal(centavosDeCompra(aplicar(venta(), captura({efectivo: 150}))), 15000);
});

test("historial del cliente: cambia el total y su día, no cuántas compras lleva", () => {
  const ms = Date.parse("2026-12-28T13:05:09-06:00");
  const c = sumarCompra(sumarCompra({}, ms - 86400000, 3000), ms, 10000);
  const r = corregirCompra(c, ms, -5000);
  assert.deepEqual(r, {totalCentavos: 8000, porDia: {"2026-12-27": 3000, "2026-12-28": 5000}});
  assert.equal(c.totalCentavos, 13000);
  // De un día que ya no se guarda: solo el total. Y nunca en negativo.
  assert.deepEqual(corregirCompra({totalCentavos: 100, porDia: {}}, ms, -500), {totalCentavos: 0, porDia: {}});
});
