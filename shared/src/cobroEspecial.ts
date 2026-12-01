// ============================================================
// Cobros especiales de la caja de mayoreo — helpers puros
// ============================================================
//
// Un cobro especial es una opción rápida que crea admin: un alias y dos
// precios (menudeo y mayoreo). En la caja se elige, se pone la cantidad y
// sale el total. No está ligado a ningún artículo: la línea usa el id
// "00000000" (no mueve existencias) y el responsable es quien está en turno.
//
// El precio se decide igual que con los artículos «Solo mayoreo»: con menos
// de `minPz` piezas en el ticket (sumando TODO lo que lleva) se cobra el
// menudeo; desde `minPz`, el de mayoreo. Lo aplica `aplicarPreciosCarrito`
// con los campos `precioMenudeo` y `menudeoMinPz` de la línea.
//
// Sin dependencias de Firestore ni de React: lo usan admin-web (captura) y
// nodo-web (caja).

import { PIEZAS_MAYOREO, piezasDelTicket, type LineaMayoreo } from "./mayoreo";
import type { CobroEspecial, CobrosEspeciales } from "./schema";

/** Id de las líneas que no son un artículo del catálogo: no mueven
 *  existencias (mismo que los «no registrados»). */
const ID_SIN_ARTICULO = "00000000";

export const MAX_NOMBRE_COBRO_ESPECIAL = 40;
/** Tope de opciones: la caja las muestra todas en una lista para tocar. */
export const MAX_COBROS_ESPECIALES = 30;
const MAX_PIEZAS_MAYOREO = 999;

/** Lo que captura el formulario de admin (los inputs son texto). */
export type CobroEspecialTexto = {
  nombre: string;
  precio: string;
  menudeo: string;
  minPz: string;
  /** Precio para clientes especiales (opcional). */
  especial: string;
};

/** Formulario vacío: el mayoreo empieza en la regla de la tienda. */
export const COBRO_ESPECIAL_VACIO: CobroEspecialTexto = {
  nombre: "",
  precio: "",
  menudeo: "",
  minPz: String(PIEZAS_MAYOREO),
  especial: "",
};

/**
 * Valida lo que captura admin. Devuelve el mensaje de error (para mostrarlo
 * tal cual) o `null`:
 *   - Nombre obligatorio.
 *   - Precio de mayoreo > 0 y menudeo mayor que el de mayoreo.
 *   - Piezas para el mayoreo: entero de 2 o más.
 */
export function validarCobroEspecial(t: CobroEspecialTexto): string | null {
  const nombre = (t.nombre ?? "").trim();
  if (!nombre) return "Falta el nombre";
  if (nombre.length > MAX_NOMBRE_COBRO_ESPECIAL) {
    return `El nombre no puede pasar de ${MAX_NOMBRE_COBRO_ESPECIAL} letras`;
  }
  const rawMenudeo = (t.menudeo ?? "").trim();
  if (!rawMenudeo) return "Falta el precio menudeo";
  const menudeo = Number(rawMenudeo);
  if (!Number.isFinite(menudeo) || menudeo <= 0) {
    return "El precio menudeo debe ser mayor que 0";
  }
  const rawPrecio = (t.precio ?? "").trim();
  if (!rawPrecio) return "Falta el precio de mayoreo";
  const precio = Number(rawPrecio);
  if (!Number.isFinite(precio) || precio <= 0) {
    return "El precio de mayoreo debe ser mayor que 0";
  }
  if (menudeo <= precio) {
    return `El precio menudeo ($${menudeo}) debe ser mayor que el de mayoreo ($${precio})`;
  }
  const rawMin = (t.minPz ?? "").trim();
  if (!rawMin) return "Falta desde cuántas piezas es mayoreo";
  const minPz = Number(rawMin);
  if (!Number.isInteger(minPz) || minPz < 2 || minPz > MAX_PIEZAS_MAYOREO) {
    return "Las piezas para el mayoreo deben ser un número entero de 2 o más";
  }
  const rawEspecial = (t.especial ?? "").trim();
  if (rawEspecial) {
    const especial = Number(rawEspecial);
    if (!Number.isFinite(especial) || especial <= 0) {
      return "El precio especial debe ser mayor que 0";
    }
    if (especial >= precio) {
      return `El precio especial ($${especial}) debe ser menor que el de mayoreo ($${precio})`;
    }
  }
  return null;
}

/** Formulario → los campos que se guardan. Validar antes con
 *  `validarCobroEspecial`. */
export function cobroEspecialDeTexto(
  t: CobroEspecialTexto,
): Pick<CobroEspecial, "nombre" | "precio" | "menudeo" | "minPz" | "especial"> {
  const especial = (t.especial ?? "").trim();
  return {
    nombre: t.nombre.trim(),
    precio: Number(t.precio.trim()),
    menudeo: Number(t.menudeo.trim()),
    minPz: Number(t.minPz.trim()),
    ...(especial ? { especial: Number(especial) } : {}),
  };
}

/** Opción guardada → formulario (para editarla). */
export function cobroEspecialATexto(o: CobroEspecial): CobroEspecialTexto {
  return {
    nombre: o.nombre,
    precio: String(o.precio),
    menudeo: String(o.menudeo),
    minPz: String(o.minPz),
    especial: especialDeCobro(o) !== undefined ? String(o.especial) : "",
  };
}

/** El precio especial de la opción si sirve (mayor que 0 y menor que el de
 *  mayoreo); si no, `undefined` (la opción se cobra sin precio especial). */
export function especialDeCobro(
  o: Pick<CobroEspecial, "precio" | "especial">,
): number | undefined {
  const e = o.especial;
  return typeof e === "number" && Number.isFinite(e) && e > 0 && e < o.precio ? e : undefined;
}

/** Una opción leída de Firestore que la caja puede cobrar sin riesgo. */
export function cobroEspecialValido(o: unknown): o is CobroEspecial {
  if (!o || typeof o !== "object") return false;
  const c = o as Partial<CobroEspecial>;
  return (
    typeof c.id === "string" &&
    c.id !== "" &&
    typeof c.nombre === "string" &&
    c.nombre.trim() !== "" &&
    typeof c.precio === "number" &&
    typeof c.menudeo === "number" &&
    Number.isFinite(c.precio) &&
    Number.isFinite(c.menudeo) &&
    c.precio > 0 &&
    c.menudeo > c.precio &&
    typeof c.minPz === "number" &&
    Number.isInteger(c.minPz) &&
    c.minPz >= 2
  );
}

/** Todas las opciones válidas del doc, en el orden en que se crearon. */
export function listaCobrosEspeciales(
  datos: CobrosEspeciales | null | undefined,
): CobroEspecial[] {
  const lista: CobroEspecial[] = [];
  for (const [id, o] of Object.entries(datos?.opciones ?? {})) {
    const conId = o && typeof o === "object" ? { ...o, id } : o;
    if (cobroEspecialValido(conId)) lista.push(conId);
  }
  return lista.sort(
    (a, b) =>
      (a.creado ?? 0) - (b.creado ?? 0) || a.nombre.localeCompare(b.nombre, "es"),
  );
}

/** Las que ve la caja: válidas y prendidas. */
export function cobrosEspecialesActivos(
  datos: CobrosEspeciales | null | undefined,
): CobroEspecial[] {
  return listaCobrosEspeciales(datos).filter((o) => o.activo !== false);
}

/** «$30 c/u · $24 desde 3 pzas» (+ «· especial $20» si tiene). */
export function textoCobroEspecial(
  o: Pick<CobroEspecial, "precio" | "menudeo" | "minPz" | "especial">,
): string {
  const especial = especialDeCobro(o);
  return `$${o.menudeo} c/u · $${o.precio} desde ${o.minPz} pzas${
    especial !== undefined ? ` · especial $${especial}` : ""
  }`;
}

/** Llave de la línea en el carrito: una sola línea por opción. */
export function llaveCobroEspecial(id: string): string {
  return `especial_${id}`;
}

/** Campos de la línea de carrito de un cobro especial. `precio` es el de
 *  mayoreo; el menudeo lo pone `aplicarPreciosCarrito` mientras el ticket no
 *  junte `menudeoMinPz` piezas. */
export type LineaCobroEspecial = {
  id: string;
  cantidad: string;
  precio: string;
  nombrePublico: string;
  descripcion: string;
  cobroEspecialId: string;
  precioMenudeo: number;
  menudeoMinPz: number;
  /** Solo si la opción tiene precio especial válido. */
  precioEspecial?: number;
};

export function lineaCobroEspecial(
  o: CobroEspecial,
  cantidad: number,
): LineaCobroEspecial {
  return {
    id: ID_SIN_ARTICULO,
    cantidad: String(cantidad),
    precio: String(o.precio),
    nombrePublico: o.nombre,
    descripcion: "",
    cobroEspecialId: o.id,
    precioMenudeo: o.menudeo,
    menudeoMinPz: o.minPz,
    ...(especialDeCobro(o) !== undefined ? { precioEspecial: especialDeCobro(o) } : {}),
  };
}

/**
 * Lo que costarían `cantidad` piezas de la opción en un ticket que ya lleva
 * `otras` líneas (sin contar la de esta misma opción): el precio por pieza,
 * si es menudeo o precio especial, y el total. Misma regla que
 * `aplicarPreciosCarrito` (`precioEspecial`: hay cliente especial activo).
 */
export function cotizarCobroEspecial(
  o: Pick<CobroEspecial, "precio" | "menudeo" | "minPz" | "especial">,
  cantidad: number,
  otras: readonly LineaMayoreo[] = [],
  opciones: { precioEspecial?: boolean } = {},
): { precio: number; menudeo: boolean; especial: boolean; total: number; piezasTicket: number } {
  const piezasTicket = piezasDelTicket(otras) + cantidad;
  const menudeo = piezasTicket < o.minPz;
  const precioEspecial = especialDeCobro(o);
  const especial = !menudeo && !!opciones.precioEspecial && precioEspecial !== undefined;
  const precio = menudeo ? o.menudeo : especial ? precioEspecial! : o.precio;
  return { precio, menudeo, especial, total: precio * cantidad, piezasTicket };
}
