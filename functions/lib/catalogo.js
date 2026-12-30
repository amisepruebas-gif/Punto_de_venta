"use strict";
// ============================================================
// Catálogo en línea para clientes de mayoreo — lógica pura del servidor
// ============================================================
// La contraseña (cómo se compara y cuáles se rechazan) es copia a mano de
// shared/src/catalogo.ts y el precio de cada cliente, de `precioDeCliente` en
// shared/src/mayoreo.ts: si cambias una, cambia la otra (se comparan en
// admin-web/src/lib/__tests__/catalogo.test.ts). Aquí además: cómo se guarda
// la contraseña, qué ve cada cliente y cómo se arma un pedido.
// Tests: functions/test/catalogo.test.js.

const crypto = require("crypto");
const {promisify} = require("util");

const scrypt = promisify(crypto.scrypt);

const SESION_MS = 60 * 24 * 60 * 60 * 1000;
/** Con menos que esto por delante, usar la página alarga la sesión. */
const RENOVAR_MS = 45 * 24 * 60 * 60 * 1000;
const MAX_SESIONES = 10;
const MAX_PENDIENTES = 20;

const MIN_CLAVE = 6;
const MAX_CLAVE = 60;
const MAX_ALIAS = 40;
const MAX_NOTA = 300;
const MAX_PIEZAS = 9999;
const MAX_RENGLONES = 300;

// ---------- Contraseña ----------

// Sin letras ni números que se confundan al leerla (l, i, o, 0, 1).
const ALFABETO_CLAVE = "abcdefghjkmnpqrstuvwxyz23456789";
const LARGO_CLAVE = 8;
const CLAVES_COMUNES = new Set([
  "contraseña", "contrasena", "password", "qwerty", "catalogo", "catálogo", "mayoreo",
  "llavero", "llaveros", "amise123", "abc123", "abcdef",
]);

/** No importan las mayúsculas ni los espacios de las orillas. */
function normalizarClave(clave) {
  return (typeof clave === "string" ? clave : "").normalize("NFKC").trim().toLowerCase();
}

/** Qué está mal en la contraseña que elige el cliente, o null. */
function validarClave(clave, telefono = "") {
  const c = normalizarClave(clave);
  if (c.length < MIN_CLAVE) return `Usa al menos ${MIN_CLAVE} letras o números`;
  if (c.length > MAX_CLAVE) return `Usa máximo ${MAX_CLAVE} letras o números`;
  const facil = new Set(c).size < 3 ||
    "01234567890123456789".includes(c) ||
    "98765432109876543210".includes(c) ||
    telefono.includes(c) ||
    CLAVES_COMUNES.has(c);
  return facil ? "Esa es muy fácil de adivinar: usa otra" : null;
}

/** La que se le da al cliente: 8 letras y números al azar. */
function generarClave(randomInt = crypto.randomInt) {
  let c = "";
  while (c.length < LARGO_CLAVE) c += ALFABETO_CLAVE[randomInt(0, ALFABETO_CLAVE.length)];
  return c;
}

/** scrypt con una sal por cliente y el secreto de las functions: con un
 *  respaldo de la base no se pueden probar contraseñas. */
async function hashClave(pepper, sal, clave) {
  const conSecreto = crypto.createHmac("sha256", String(pepper))
      .update(`catalogo:${normalizarClave(clave)}`).digest();
  return (await scrypt(conSecreto, String(sal), 32)).toString("hex");
}

async function claveCoincide(pepper, acceso, clave) {
  const a = Buffer.from(await hashClave(pepper, acceso.sal, clave), "hex");
  const b = Buffer.from(String(acceso.claveHash || ""), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- Qué ve el cliente ----------

/** Lo que el cliente paga por pieza: su precio si admin le puso uno; si no,
 *  el de mayoreo. */
function precioDeCliente(opcion, precios) {
  const p = precios[opcion.id];
  return typeof p === "number" && Number.isFinite(p) && p > 0 && p < opcion.precio ?
    p : opcion.precio;
}

const texto = (v) => (typeof v === "string" ? v : "");
const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

/** Los cobros especiales prendidos y bien guardados, en el orden de la caja. */
function categoriasPrendidas(opciones) {
  return Object.values(opciones || {})
      .filter((o) => o && texto(o.id) && texto(o.nombre) && o.activo !== false &&
        typeof o.precio === "number" && Number.isFinite(o.precio) && o.precio > 0)
      .sort((a, b) => (a.creado || 0) - (b.creado || 0) || a.nombre.localeCompare(b.nombre, "es"));
}

/**
 * Lo que está a la vista de los clientes: sin lo oculto (una carpeta oculta
 * tapa todo lo que tiene dentro), sin los modelos cuya categoría se apagó o se
 * borró y sin carpetas que se quedaron vacías. Sin precios: esos dependen de
 * cada cliente.
 */
function vistaCatalogo({carpetas, articulos}, opciones) {
  const categorias = categoriasPrendidas(opciones);
  const prendidas = new Set(categorias.map((c) => c.id));
  const porId = new Map(carpetas.map((c) => [c.id, c]));
  /** De la carpeta hacia arriba. */
  const ruta = (id) => {
    const r = [];
    const vistas = new Set();
    for (let c = porId.get(id); c && !vistas.has(c.id); c = porId.get(c.padreId)) {
      vistas.add(c.id);
      r.push(c);
    }
    return r;
  };
  const conAlgo = new Set();
  const visibles = [];
  for (const a of articulos) {
    if (a.oculto || !a.foto || !prendidas.has(a.categoriaId)) continue;
    const arriba = ruta(a.carpetaId);
    if (arriba.some((c) => c.oculta)) continue;
    for (const c of arriba) conAlgo.add(c.id);
    visibles.push(a);
  }
  // Los que no tienen nombre salen en el orden en que se subieron.
  visibles.sort((a, b) => texto(a.creadoISO).localeCompare(texto(b.creadoISO)) ||
    a.id.localeCompare(b.id));
  const usadas = new Set(visibles.map((a) => a.categoriaId));
  return {
    categorias: categorias.filter((c) => usadas.has(c.id)),
    carpetas: carpetas.filter((c) => conAlgo.has(c.id)).map((c) => ({
      id: c.id, nombre: texto(c.nombre), padreId: porId.has(c.padreId) ? c.padreId : null,
      etiquetas: lista(c.etiquetas), ...(c.imagen ? {imagen: c.imagen} : {}),
    })),
    articulos: visibles.map((a) => ({
      id: a.id, nombre: texto(a.nombre), carpetaId: porId.has(a.carpetaId) ? a.carpetaId : null,
      categoriaId: a.categoriaId, etiquetas: lista(a.etiquetas), foto: a.foto,
    })),
  };
}

/** Las categorías de la vista con lo que paga ese cliente, o sin precio si
 *  admin se los apagó. */
function categoriasDe(vista, cliente) {
  const ver = cliente.catalogo.verPrecios !== false;
  return vista.categorias.map((c) => ({
    id: c.id, nombre: c.nombre,
    ...(ver ? {precio: precioDeCliente(c, cliente.precios || {})} : {}),
  }));
}

/** Huella de las carpetas y modelos a la vista: si la página ya la tiene, no
 *  se le vuelven a mandar. */
function huella(vista) {
  return crypto.createHash("sha256")
      .update(JSON.stringify([vista.carpetas, vista.articulos])).digest("hex").slice(0, 24);
}

// ---------- Pedidos ----------

/** Lo que mandó la página, ya revisado: `{pedido}` o `{error}`. */
function leerPedido(d) {
  const id = texto(d.id);
  if (!/^[A-Za-z0-9_-]{16,60}$/.test(id)) return {error: "Falta el pedido"};
  const alias = texto(d.alias).replace(/\s+/g, " ").trim();
  if (!alias) return {error: "Escribe tu alias"};
  if (alias.length > MAX_ALIAS) return {error: `El alias no puede pasar de ${MAX_ALIAS} letras`};
  const nota = texto(d.nota).trim();
  if (nota.length > MAX_NOTA) return {error: `La nota no puede pasar de ${MAX_NOTA} letras`};
  if (!Array.isArray(d.renglones) || d.renglones.length === 0) return {error: "Tu pedido está vacío"};
  if (d.renglones.length > MAX_RENGLONES) {
    return {error: `Máximo ${MAX_RENGLONES} modelos por pedido: mándalo en dos`};
  }
  const cantidades = new Map();
  for (const r of d.renglones) {
    const cantidad = r && r.cantidad;
    if (!r || !texto(r.articuloId) || !Number.isInteger(cantidad) || cantidad < 1) {
      return {error: "Revisa las cantidades de tu pedido"};
    }
    cantidades.set(r.articuloId, (cantidades.get(r.articuloId) || 0) + cantidad);
  }
  if ([...cantidades.values()].some((c) => c > MAX_PIEZAS)) {
    return {error: `Máximo ${MAX_PIEZAS} piezas de cada modelo`};
  }
  return {pedido: {id, alias, nota, cantidades}};
}

/**
 * Los renglones del pedido con el nombre, la foto y lo que cuestan hoy para
 * ese cliente. `faltan`: modelos que ya no están a la vista.
 */
function armarRenglones(cantidades, vista, precios) {
  const modelos = new Map(vista.articulos.map((a) => [a.id, a]));
  const categorias = new Map(vista.categorias.map((c) => [c.id, c]));
  const renglones = [];
  const faltan = [];
  let piezas = 0;
  let totalCentavos = 0;
  for (const [articuloId, cantidad] of cantidades) {
    const a = modelos.get(articuloId);
    if (!a) {
      faltan.push(articuloId);
      continue;
    }
    const c = categorias.get(a.categoriaId);
    const precio = precioDeCliente(c, precios || {});
    piezas += cantidad;
    totalCentavos += Math.round(precio * 100) * cantidad;
    renglones.push({
      articuloId, nombre: a.nombre, foto: a.foto,
      categoriaId: c.id, categoria: c.nombre, cantidad, precio,
    });
  }
  return {renglones, faltan, piezas, totalCentavos};
}

/** Un pedido guardado como lo ve su cliente. */
function pedidoVisto(p, verPrecios) {
  return {
    id: p.id, alias: p.alias, ...(p.nota ? {nota: p.nota} : {}),
    estado: p.estado, creadoISO: p.creadoISO, piezas: p.piezas,
    ...(verPrecios ? {totalCentavos: p.totalCentavos} : {}),
    renglones: (p.renglones || []).map(({precio, ...r}) => (verPrecios ? {...r, precio} : r)),
  };
}

module.exports = {
  SESION_MS,
  RENOVAR_MS,
  MAX_SESIONES,
  MAX_PENDIENTES,
  MAX_ALIAS,
  MAX_NOTA,
  MAX_PIEZAS,
  MAX_RENGLONES,
  normalizarClave,
  validarClave,
  generarClave,
  hashClave,
  claveCoincide,
  precioDeCliente,
  vistaCatalogo,
  categoriasDe,
  huella,
  leerPedido,
  armarRenglones,
  pedidoVisto,
};
