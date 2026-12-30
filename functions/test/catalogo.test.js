"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const cat = require("../lib/catalogo");

const OPCIONES = {
  lla: {id: "lla", nombre: "Llavero", precio: 24, menudeo: 29, minPz: 3, activo: true, creado: 2},
  tote: {id: "tote", nombre: "Tote Bag", precio: 70, menudeo: 100, minPz: 3, activo: true, creado: 1},
  off: {id: "off", nombre: "Gorra", precio: 50, menudeo: 60, minPz: 3, activo: false, creado: 3},
  sinUso: {id: "sinUso", nombre: "Pin", precio: 8, menudeo: 14, minPz: 3, activo: true, creado: 4},
  rota: {id: "rota", nombre: "Rota", precio: "x", activo: true},
};
const carpeta = (id, padreId = null, extra = {}) =>
  ({id, nombre: id.toUpperCase(), padreId, etiquetas: ["t"], creadoISO: "2026-12-30T10:00:00.000Z", ...extra});
const modelo = (id, carpetaId, categoriaId, extra = {}) =>
  ({id, nombre: "", carpetaId, categoriaId, etiquetas: [], foto: `f${id}`, creadoISO: "2026-12-30T10:00:00.000Z", ...extra});
const ids = (xs) => xs.map((x) => x.id);

const CRUDO = {
  carpetas: [
    carpeta("a", null, {imagen: "img1"}), carpeta("b", "a"), carpeta("vacia"),
    carpeta("oculta", null, {oculta: true}), carpeta("dentro", "oculta"),
  ],
  articulos: [
    modelo("m2", "b", "lla", {creadoISO: "2026-12-30T10:00:02.000Z"}),
    modelo("m1", "b", "lla", {creadoISO: "2026-12-30T10:00:01.000Z", nombre: "Gato"}),
    modelo("suelto", null, "tote", {creadoISO: "2026-12-30T10:00:03.000Z"}),
    modelo("huerfano", "ya-no-existe", "tote", {creadoISO: "2026-12-30T10:00:04.000Z"}),
    modelo("escondido", "b", "lla", {oculto: true}),
    modelo("tapado", "dentro", "lla"),
    modelo("apagado", "b", "off"),
    modelo("sinCategoria", "b", "borrada"),
    modelo("precioRoto", "b", "rota"),
  ],
};

test("el cliente solo ve lo que no está oculto ni apagado", () => {
  const v = cat.vistaCatalogo(CRUDO, OPCIONES);
  assert.deepEqual(ids(v.articulos), ["m1", "m2", "suelto", "huerfano"]);
  // La carpeta vacía, la oculta y la de adentro no salen.
  assert.deepEqual(ids(v.carpetas), ["a", "b"]);
  // En el orden de la caja y solo las que tienen modelos.
  assert.deepEqual(ids(v.categorias), ["tote", "lla"]);
  // Lo que perdió su carpeta va al inicio.
  assert.equal(v.articulos[3].carpetaId, null);
  assert.equal(v.carpetas[0].imagen, "img1");
  assert.ok(!("imagen" in v.carpetas[1]));
});

test("lo que se manda no lleva datos de adentro", () => {
  const v = cat.vistaCatalogo(CRUDO, OPCIONES);
  assert.deepEqual(Object.keys(v.articulos[0]).sort(),
      ["carpetaId", "categoriaId", "etiquetas", "foto", "id", "nombre"]);
  assert.deepEqual(Object.keys(v.carpetas[1]).sort(), ["etiquetas", "id", "nombre", "padreId"]);
});

test("carpetas que se contienen entre sí no lo traban", () => {
  const v = cat.vistaCatalogo({
    carpetas: [carpeta("x", "y"), carpeta("y", "x")], articulos: [modelo("m", "x", "lla")],
  }, OPCIONES);
  assert.deepEqual(ids(v.carpetas), ["x", "y"]);
});

test("cada cliente ve su precio, el de mayoreo si no tiene, o ninguno", () => {
  const v = cat.vistaCatalogo(CRUDO, OPCIONES);
  const de = (cliente) => cat.categoriasDe(v, cliente).map((c) => [c.id, c.precio]);
  assert.deepEqual(de({catalogo: {verPrecios: true}}), [["tote", 70], ["lla", 24]]);
  assert.deepEqual(de({catalogo: {verPrecios: true}, precios: {lla: 20, tote: 90}}), [["tote", 70], ["lla", 20]]);
  const sin = cat.categoriasDe(v, {catalogo: {verPrecios: false}, precios: {lla: 20}});
  assert.ok(sin.every((c) => !("precio" in c)));
  // Tampoco se cuela el menudeo ni nada más de la opción.
  assert.deepEqual(Object.keys(cat.categoriasDe(v, {catalogo: {}})[0]).sort(), ["id", "nombre", "precio"]);
});

test("la huella cambia con lo que se ve, no con los precios", () => {
  const h = (crudo, op) => cat.huella(cat.vistaCatalogo(crudo, op));
  const base = h(CRUDO, OPCIONES);
  assert.equal(h(CRUDO, {...OPCIONES, lla: {...OPCIONES.lla, precio: 10}}), base);
  assert.notEqual(h(CRUDO, {...OPCIONES, lla: {...OPCIONES.lla, activo: false}}), base);
  const otra = {...CRUDO, articulos: CRUDO.articulos.map((a) => (a.id === "m1" ? {...a, nombre: "Gata"} : a))};
  assert.notEqual(h(otra, OPCIONES), base);
});

test("contraseña: se guarda con sal y secreto, y no importan mayúsculas", async () => {
  const sal = "ab".repeat(16);
  const claveHash = await cat.hashClave("secreto", sal, "Gatito22");
  assert.match(claveHash, /^[0-9a-f]{64}$/);
  assert.equal(await cat.claveCoincide("secreto", {sal, claveHash}, " gatito22 "), true);
  assert.equal(await cat.claveCoincide("secreto", {sal, claveHash}, "gatito23"), false);
  assert.equal(await cat.claveCoincide("otro", {sal, claveHash}, "gatito22"), false);
  assert.equal(await cat.claveCoincide("secreto", {sal: "cd".repeat(16), claveHash}, "gatito22"), false);
  // Sin contraseña guardada nunca coincide.
  assert.equal(await cat.claveCoincide("secreto", {sal: "", claveHash: ""}, ""), false);
});

test("la contraseña que se genera pasa la misma revisión", () => {
  const vistas = new Set();
  for (let i = 0; i < 300; i++) {
    const c = cat.generarClave();
    assert.match(c, /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/);
    vistas.add(c);
  }
  assert.equal(vistas.size, 300);
});

const ID = "p-0123456789abcdef";

test("leerPedido: junta repetidos y limpia los textos", () => {
  const {pedido} = cat.leerPedido({
    id: ID, alias: "  La   tiendita ", nota: " gracias ",
    renglones: [{articuloId: "m1", cantidad: 2}, {articuloId: "m2", cantidad: 1}, {articuloId: "m1", cantidad: 3}],
  });
  assert.equal(pedido.alias, "La tiendita");
  assert.equal(pedido.nota, "gracias");
  assert.deepEqual([...pedido.cantidades], [["m1", 5], ["m2", 1]]);
});

test("leerPedido: rechaza lo que no es un pedido", () => {
  const bien = {id: ID, alias: "Ana", renglones: [{articuloId: "m1", cantidad: 1}]};
  assert.ok(cat.leerPedido(bien).pedido);
  for (const mal of [
    {id: "corto"}, {id: null}, {id: "../../otro/documento/x"}, {alias: "  "}, {alias: "x".repeat(41)},
    {nota: "x".repeat(301)}, {renglones: []}, {renglones: null}, {renglones: [null]},
    {renglones: [{articuloId: "m1", cantidad: 0}]}, {renglones: [{articuloId: "m1", cantidad: 1.5}]},
    {renglones: [{articuloId: "m1", cantidad: "2"}]}, {renglones: [{articuloId: "m1", cantidad: 10000}]},
    {renglones: [{articuloId: 7, cantidad: 1}]},
    {renglones: Array.from({length: 301}, (_, i) => ({articuloId: `m${i}`, cantidad: 1}))},
  ]) {
    assert.equal(typeof cat.leerPedido({...bien, ...mal}).error, "string", JSON.stringify(mal).slice(0, 60));
  }
});

test("armarRenglones: precio de hoy de ese cliente y qué ya no está", () => {
  const v = cat.vistaCatalogo(CRUDO, OPCIONES);
  const r = cat.armarRenglones(new Map([["m1", 5], ["suelto", 2], ["escondido", 1], ["nada", 1]]), v, {lla: 20.5});
  assert.deepEqual(r.faltan, ["escondido", "nada"]);
  assert.equal(r.piezas, 7);
  assert.equal(r.totalCentavos, 2050 * 5 + 7000 * 2);
  assert.deepEqual(r.renglones[0], {
    articuloId: "m1", nombre: "Gato", foto: "fm1", categoriaId: "lla", categoria: "Llavero", cantidad: 5, precio: 20.5,
  });
});

test("un pedido sin precios no los lleva por ningún lado", () => {
  const p = {
    id: ID, telefono: "5512345678", nombre: "Ana", alias: "Ana", estado: "pendiente",
    creadoISO: "2026-12-30T10:00:00.000Z", piezas: 1, totalCentavos: 2400,
    renglones: [{articuloId: "m1", nombre: "", foto: "f", categoriaId: "lla", categoria: "Llavero", cantidad: 1, precio: 24}],
  };
  assert.equal(cat.pedidoVisto(p, true).renglones[0].precio, 24);
  assert.equal(cat.pedidoVisto(p, true).totalCentavos, 2400);
  const sin = JSON.stringify(cat.pedidoVisto(p, false));
  assert.ok(!sin.includes("precio") && !sin.includes("Centavos") && !sin.includes("5512345678"));
});
