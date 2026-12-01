// ============================================================
// Artículos de mayoreo — registro simplificado, precios en escalera y
// códigos de artículo final. Helpers puros (sin Firestore ni React).
// ============================================================
//
// Un artículo «Solo mayoreo» lleva categoría y subcategoría obligatorias. Su
// precio (mayoreo y menudeo) sale de una escalera: si el artículo tiene
// `heredaPrecio`, el de su subcategoría y, si no hay, el de su categoría
// (`PreciosMayoreo`, doc `datos/_preciosMayoreo`); sin esa marca el precio
// es del artículo. El artículo guarda copia del precio vigente en
// `precioVenta`/`precioMenudeo`, igual que con las zonas, para que la caja,
// el ticket y las etiquetas lean solo el artículo.
//
// La marca es `heredaPrecio` y no al revés a propósito: un artículo de antes
// de la escalera no la trae, así que su precio se queda como estaba aunque
// después se le ponga precio a su categoría.
//
// "Artículo final" = lo que se etiqueta, se cuenta y se vende: el artículo
// si no tiene variaciones, o cada variación. Todos tienen un código de 8
// dígitos: el `id` del artículo o el `codigoBarras` de la variación.
//
// Espejo en functions (CommonJS, no importa shared): lib/preciosMayoreo.js.
// Tests: admin-web/src/lib/__tests__/articuloMayoreo.test.ts.

import { normalizarTexto } from "./busqueda";
import { validarPrecioMenudeo } from "./mayoreo";
import type {
  Articulo,
  ArticuloSubvariacion,
  PrecioMayoreoNivel,
  PreciosMayoreo,
} from "./schema";

// ---------- Precios en escalera ----------

export type OrigenPrecioMayoreo = "articulo" | "subcategoria" | "categoria";

export type PrecioMayoreoResuelto = PrecioMayoreoNivel & {
  origen: OrigenPrecioMayoreo;
};

/** Un nivel sirve si el precio es mayor que 0 y el menudeo es mayor que el
 *  precio. Uno incompleto o inválido se trata como si no existiera. */
export function nivelPrecioValido(n: unknown): n is PrecioMayoreoNivel {
  if (!n || typeof n !== "object") return false;
  const { precio, menudeo } = n as Partial<PrecioMayoreoNivel>;
  return (
    typeof precio === "number" &&
    typeof menudeo === "number" &&
    Number.isFinite(precio) &&
    Number.isFinite(menudeo) &&
    precio > 0 &&
    menudeo > precio
  );
}

/** El precio especial del nivel si sirve (mayor que 0 y menor que el de
 *  mayoreo); si no, `undefined`: el nivel sigue valiendo, sin especial. */
export function especialDeNivel(n: unknown): number | undefined {
  if (!n || typeof n !== "object") return undefined;
  const { precio, especial } = n as Partial<PrecioMayoreoNivel>;
  return typeof especial === "number" &&
    Number.isFinite(especial) &&
    typeof precio === "number" &&
    especial > 0 &&
    especial < precio
    ? especial
    : undefined;
}

/** Copia limpia del nivel: precio, menudeo y el especial solo si sirve. */
function nivelLimpio(n: PrecioMayoreoNivel): PrecioMayoreoNivel {
  const especial = especialDeNivel(n);
  return {
    precio: n.precio,
    menudeo: n.menudeo,
    ...(especial !== undefined ? { especial } : {}),
  };
}

/** Precio que el artículo hereda: el de su subcategoría si tiene uno
 *  válido; si no, el de su categoría. `null` si ninguna lo tiene. */
export function resolverPrecioHeredado(
  art: Pick<Articulo, "categoriaId" | "subcategoriaId">,
  precios: PreciosMayoreo | null | undefined,
): PrecioMayoreoResuelto | null {
  const sub = art.subcategoriaId
    ? precios?.subcategorias?.[art.subcategoriaId]
    : undefined;
  if (nivelPrecioValido(sub)) {
    return { ...nivelLimpio(sub), origen: "subcategoria" };
  }
  const cat = art.categoriaId ? precios?.categorias?.[art.categoriaId] : undefined;
  if (nivelPrecioValido(cat)) {
    return { ...nivelLimpio(cat), origen: "categoria" };
  }
  return null;
}

/** Precio vigente de un artículo de mayoreo y de dónde sale. Sin
 *  `heredaPrecio` es el del artículo (o `null` si lo tiene mal). */
export function resolverPrecioMayoreo(
  art: Pick<
    Articulo,
    | "categoriaId"
    | "subcategoriaId"
    | "heredaPrecio"
    | "precioVenta"
    | "precioMenudeo"
    | "precioEspecial"
  >,
  precios: PreciosMayoreo | null | undefined,
): PrecioMayoreoResuelto | null {
  if (art.heredaPrecio !== true) {
    const nivel: PrecioMayoreoNivel = {
      precio: Number(art.precioVenta),
      menudeo: Number(art.precioMenudeo),
      ...(art.precioEspecial ? { especial: Number(art.precioEspecial) } : {}),
    };
    return nivelPrecioValido(nivel) ? { ...nivelLimpio(nivel), origen: "articulo" } : null;
  }
  return resolverPrecioHeredado(art, precios);
}

/** Valida los precios que captura un editor (como texto): mayoreo, menudeo
 *  y el especial (opcional, menor que el de mayoreo). Devuelve el mensaje de
 *  error o `null`. */
export function validarPrecioNivel(
  precio: string,
  menudeo: string,
  especial = "",
): string | null {
  const raw = (precio ?? "").trim();
  if (!raw) return "Falta el precio de mayoreo";
  const p = Number(raw);
  if (!Number.isFinite(p) || p <= 0) {
    return "El precio de mayoreo debe ser mayor que 0";
  }
  const errorMenudeo = validarPrecioMenudeo(true, menudeo, p);
  if (errorMenudeo) return errorMenudeo;
  const rawEspecial = (especial ?? "").trim();
  if (rawEspecial) {
    const e = Number(rawEspecial);
    if (!Number.isFinite(e) || e <= 0) return "El precio especial debe ser mayor que 0";
    if (e >= p) return `El precio especial ($${e}) debe ser menor que el de mayoreo ($${p})`;
  }
  return null;
}

/** Los precios capturados como texto → nivel numérico (el especial solo si
 *  se escribió). Validar antes con `validarPrecioNivel`. */
export function nivelDeTexto(
  precio: string,
  menudeo: string,
  especial = "",
): PrecioMayoreoNivel {
  const e = (especial ?? "").trim();
  return {
    precio: Number(precio.trim()),
    menudeo: Number(menudeo.trim()),
    ...(e ? { especial: Number(e) } : {}),
  };
}

/** Campos de precio que se guardan en el artículo para `nivel`. La utilidad
 *  se calcula igual que en el editor general y en las zonas. `precioEspecial`
 *  solo viene si el nivel tiene uno válido: al ACTUALIZAR un artículo, quien
 *  guarda debe borrar el campo cuando no venga. */
export function camposPrecioMayoreo(
  nivel: PrecioMayoreoNivel,
  art: Pick<Articulo, "preciCompra" | "cantidad">,
): Pick<
  Articulo,
  "precioVenta" | "precioMenudeo" | "precioEspecial" | "utilidad" | "utilidadTotal"
> {
  const utilidad = nivel.precio - (Number(art.preciCompra) || 0);
  const especial = especialDeNivel(nivel);
  return {
    precioVenta: String(nivel.precio),
    precioMenudeo: String(nivel.menudeo),
    ...(especial !== undefined ? { precioEspecial: String(especial) } : {}),
    utilidad: String(utilidad),
    utilidadTotal: String(utilidad * (Number(art.cantidad) || 0)),
  };
}

// ---------- Nombres automáticos ----------

function numeroVariacion(nombre: string): number | null {
  const m = /^m(\d{1,6})$/i.exec((nombre ?? "").trim());
  return m ? Number(m[1]) : null;
}

/** Siguiente número libre para una variación sin nombre: el mayor «mN» que
 *  ya exista más uno. */
export function siguienteNumeroVariacion(nombres: Iterable<string>): number {
  let max = 0;
  for (const nombre of nombres) {
    const n = numeroVariacion(nombre);
    if (n !== null && n > max) max = n;
  }
  return max + 1;
}

/** Copia de las variaciones con nombre en todas: las vacías reciben «m1»,
 *  «m2»… sin repetir los que ya hay. Las demás quedan igual (sin espacios
 *  a los lados). */
export function nombrarVariaciones<T extends { nombre: string }>(
  subs: readonly T[],
): T[] {
  let n = siguienteNumeroVariacion(subs.map((s) => s.nombre));
  return subs.map((s) => {
    const nombre = (s.nombre ?? "").trim();
    return { ...s, nombre: nombre || `m${n++}` };
  });
}

/** Nombre para un artículo que se guarda sin nombre: la subcategoría y el
 *  siguiente número libre («Metálico 3»). `nombresExistentes` son los
 *  nombres de los demás artículos. */
export function nombreAutomaticoArticulo(
  subcategoriaNombre: string,
  nombresExistentes: Iterable<string>,
): string {
  const base = (subcategoriaNombre ?? "").trim();
  const baseN = normalizarTexto(base);
  let max = 0;
  for (const nombre of nombresExistentes) {
    const n = normalizarTexto(nombre ?? "");
    if (!n.startsWith(`${baseN} `)) continue;
    const resto = n.slice(baseN.length + 1);
    if (/^\d{1,6}$/.test(resto)) max = Math.max(max, Number(resto));
  }
  return `${base} ${max + 1}`;
}

// ---------- Validación del registro ----------

export type ArticuloMayoreoEntrada = {
  categoriaId: string;
  subcategoriaId: string;
  generoId: string;
  tieneVariaciones: boolean;
  /** Cuántas variaciones trae el formulario. */
  variaciones: number;
  /** Precio de compra, como texto. Obligatorio y mayor que 0. */
  costo: string;
  precioPropio: boolean;
  /** Solo con `precioPropio`: los precios como texto (el especial es
   *  opcional). */
  precio: string;
  menudeo: string;
  especial?: string;
};

/** Valida el registro simplificado: categoría, subcategoría y género
 *  obligatorios, precio de compra y precio de venta (el de la escalera o el
 *  propio). Devuelve el mensaje o `null`. */
export function validarArticuloMayoreo(
  e: ArticuloMayoreoEntrada,
  precios: PreciosMayoreo | null | undefined,
): string | null {
  if (!e.categoriaId) return "Elige la categoría";
  if (!e.subcategoriaId) return "Elige la subcategoría";
  if (!e.generoId) return "Elige el género";
  if (e.tieneVariaciones && e.variaciones < 1) {
    return "Agrega al menos una variación, o marca que no tiene";
  }
  const costoTxt = (e.costo ?? "").trim();
  const costo = Number(costoTxt);
  if (!costoTxt || !Number.isFinite(costo) || costo <= 0) {
    return "Falta el precio de compra";
  }
  if (e.precioPropio) return validarPrecioNivel(e.precio, e.menudeo, e.especial ?? "");
  if (!resolverPrecioHeredado(e, precios)) {
    return "Esta categoría todavía no tiene precio de mayoreo: captúralo o marca «Este artículo tiene precio diferente»";
  }
  return null;
}

// ---------- Artículos finales y sus códigos ----------

/** Forma de un código de artículo final (el `id` o un `codigoBarras`). */
export function esCodigoArticuloFinal(codigo: string): boolean {
  return /^\d{8}$/.test(codigo);
}

/** «Artículo — variación», o solo el nombre del artículo. */
export function nombreArticuloFinal(
  art: Pick<Articulo, "nombre">,
  sub?: Pick<ArticuloSubvariacion, "nombre"> | null,
): string {
  return sub ? `${art.nombre} — ${sub.nombre}` : art.nombre;
}

export type ArticuloFinal = {
  articulo: Articulo;
  subvariacion?: ArticuloSubvariacion;
  /** Código de 8 dígitos; "" si la variación todavía no tiene el suyo. */
  codigo: string;
  nombre: string;
};

/** Lo que se etiqueta y se cuenta de un artículo: él mismo, o cada una de
 *  sus variaciones. */
export function articulosFinales(art: Articulo): ArticuloFinal[] {
  const subs = art.subvariaciones ?? [];
  if (subs.length === 0) {
    return [{ articulo: art, codigo: art.id, nombre: art.nombre }];
  }
  return subs.map((s) => ({
    articulo: art,
    subvariacion: s,
    codigo: s.codigoBarras ?? "",
    nombre: nombreArticuloFinal(art, s),
  }));
}

export type VariacionPorCodigo = {
  articulo: Articulo;
  subvariacion: ArticuloSubvariacion;
};

/** Índice `codigoBarras` → variación, para los lectores de código. */
export function indiceCodigosVariacion(
  articulos: Iterable<Articulo>,
): Map<string, VariacionPorCodigo> {
  const indice = new Map<string, VariacionPorCodigo>();
  for (const articulo of articulos) {
    for (const subvariacion of articulo.subvariaciones ?? []) {
      const c = subvariacion.codigoBarras;
      if (c && esCodigoArticuloFinal(c) && !indice.has(c)) {
        indice.set(c, { articulo, subvariacion });
      }
    }
  }
  return indice;
}

/** Variaciones que todavía necesitan su código de 8 dígitos. */
export function variacionesSinCodigo(
  subs: readonly Pick<ArticuloSubvariacion, "codigoBarras">[],
): number {
  return subs.filter((s) => !s.codigoBarras).length;
}

/** Reparte `codigos` (en orden) entre las variaciones que no tienen
 *  `codigoBarras`; las que ya lo tienen lo conservan. */
export function repartirCodigosVariacion<
  T extends Pick<ArticuloSubvariacion, "codigoBarras">,
>(subs: readonly T[], codigos: readonly string[]): T[] {
  let i = 0;
  return subs.map((s) => {
    if (s.codigoBarras) return s;
    const codigo = codigos[i++];
    if (!codigo) throw new Error("Faltan códigos para las variaciones");
    return { ...s, codigoBarras: codigo };
  });
}
