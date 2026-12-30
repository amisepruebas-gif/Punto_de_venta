// ============================================================
// Catálogo en línea para clientes de mayoreo — lógica pura
// ============================================================
//
// Página aparte (catalogo-web) con la mercancía en carpetas, como en Windows:
//   - Carpeta: un grupo; puede tener otras adentro. Lleva etiquetas.
//   - Modelo: una foto con su categoría. También puede llevar etiquetas.
//   - Categoría: es un cobro especial. De ahí sale lo que paga cada cliente
//     (`precioDeCliente`): su precio o, si no tiene, el de mayoreo.
//   - Buscador: por nombre, etiqueta, carpeta o categoría.
//   - Pedido: solo dice qué quiere el cliente. No cobra ni aparta nada.
//
// El servidor (functions/lib/catalogo.js) tiene copia a mano de la regla de la
// contraseña: si cambias una, cambia la otra. Tests en
// admin-web/src/lib/__tests__/catalogo.test.ts.
// Puro: sin Firestore ni React.

import { formasCategoria, normalizarEtiqueta, normalizarTexto } from "./busqueda";
import { STORAGE_MEDIA_CATALOGO } from "./collections";
import { telefonoLegible } from "./clienteEspecial";
import type {
  ArticuloCatalogo,
  CarpetaCatalogo,
  CobroEspecial,
  EstadoPedidoCatalogo,
  PedidoCatalogo,
  RenglonPedidoCatalogo,
} from "./schema";

/** Dónde entra el cliente (va en el mensaje de WhatsApp). */
export const URL_CATALOGO = "https://amise-catalogo.web.app";

export const MAX_NOMBRE_CATALOGO = 60;
export const MAX_ETIQUETA_CATALOGO = 30;
export const MAX_ETIQUETAS_CATALOGO = 20;
export const MAX_ALIAS_CATALOGO = 40;
export const MAX_NOTA_PEDIDO = 300;
export const MAX_PIEZAS_RENGLON = 9999;
export const MAX_RENGLONES_PEDIDO = 300;
/** Fotos que se asoman en una carpeta sin imagen propia. */
export const FOTOS_VISTA_CARPETA = 3;

// ---------- Fotos ----------

export type TamanoFotoCatalogo = "grande" | "mini";

/** Dónde está en Storage. El id es al azar: sin él no se puede abrir. */
export function rutaFotoCatalogo(
  negocioId: string,
  fotoId: string,
  tamano: TamanoFotoCatalogo,
): string {
  return `${STORAGE_MEDIA_CATALOGO}/${negocioId}/${fotoId}_${tamano === "mini" ? "m" : "g"}.webp`;
}

/** `base` = «https://…/v0/b/{bucket}/o/». */
export function urlFotoCatalogo(
  base: string,
  negocioId: string,
  fotoId: string,
  tamano: TamanoFotoCatalogo,
): string {
  return `${base}${encodeURIComponent(rutaFotoCatalogo(negocioId, fotoId, tamano))}?alt=media`;
}

// ---------- Árbol de carpetas ----------

/** Lo que hace falta para mostrarlas; al cliente solo le llega esto. */
export type CarpetaVista = Pick<
  CarpetaCatalogo,
  "id" | "nombre" | "padreId" | "etiquetas" | "imagen"
>;
export type ArticuloVista = Pick<
  ArticuloCatalogo,
  "id" | "nombre" | "carpetaId" | "categoriaId" | "etiquetas" | "foto"
>;

export type ArbolCatalogo<
  C extends CarpetaVista = CarpetaCatalogo,
  A extends ArticuloVista = ArticuloCatalogo,
> = {
  carpeta: ReadonlyMap<string, C>;
  /** La que contiene a cada carpeta; null = el inicio. */
  padre: ReadonlyMap<string, string | null>;
  /** Lo que hay directamente en cada carpeta (null = el inicio), en orden. */
  subcarpetas: ReadonlyMap<string | null, C[]>;
  articulos: ReadonlyMap<string | null, A[]>;
  /** Modelos de cada carpeta, contando los de sus subcarpetas. */
  modelos: ReadonlyMap<string, number>;
};

/** Como ordena Windows: "Gato 2" antes que "Gato 10". */
const porNombre = new Intl.Collator("es", { numeric: true, sensitivity: "base" }).compare;

function agregar<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const lista = m.get(k);
  if (lista) lista.push(v);
  else m.set(k, [v]);
}

/**
 * Carpetas por nombre; modelos por nombre y, al final, los que no tienen (en
 * el orden en que vienen). Lo que se quedó sin su carpeta sale en el inicio:
 * así nada se pierde de vista.
 */
export function arbolCatalogo<C extends CarpetaVista, A extends ArticuloVista>(
  carpetas: readonly C[],
  articulos: readonly A[],
): ArbolCatalogo<C, A> {
  const carpeta = new Map(carpetas.map((c) => [c.id, c]));
  const padre = new Map<string, string | null>();
  for (const c of carpetas) {
    let p: string | null | undefined = c.padreId;
    let contiene = p && carpeta.has(p) ? p : null;
    // Dos carpetas movidas a la vez una dentro de la otra: las dos al inicio.
    for (const vistas = new Set<string>(); contiene && p && !vistas.has(p); ) {
      if (p === c.id) contiene = null;
      vistas.add(p);
      p = carpeta.get(p)?.padreId;
    }
    padre.set(c.id, contiene);
  }

  const subcarpetas = new Map<string | null, C[]>();
  for (const c of [...carpetas].sort((a, b) => porNombre(a.nombre, b.nombre))) {
    agregar(subcarpetas, padre.get(c.id) ?? null, c);
  }
  const dentro = new Map<string | null, A[]>();
  const enOrden = [...articulos].sort(
    (a, b) => Number(!a.nombre) - Number(!b.nombre) || porNombre(a.nombre, b.nombre),
  );
  for (const a of enOrden) {
    agregar(dentro, a.carpetaId && carpeta.has(a.carpetaId) ? a.carpetaId : null, a);
  }

  const modelos = new Map<string, number>();
  const contar = (id: string): number => {
    let n = dentro.get(id)?.length ?? 0;
    for (const s of subcarpetas.get(id) ?? []) n += contar(s.id);
    modelos.set(id, n);
    return n;
  };
  for (const c of subcarpetas.get(null) ?? []) contar(c.id);

  return { carpeta, padre, subcarpetas, articulos: dentro, modelos };
}

/** De la primera carpeta a esta: «Animales › Gatos». */
export function rutaCarpeta<C extends CarpetaVista>(
  arbol: Pick<ArbolCatalogo<C, never>, "carpeta" | "padre">,
  id: string | null,
): C[] {
  const ruta: C[] = [];
  for (let p = id; p; p = arbol.padre.get(p) ?? null) {
    const c = arbol.carpeta.get(p);
    if (!c) break;
    ruta.unshift(c);
  }
  return ruta;
}

/** Todo lo que hay dentro de una carpeta, también en sus subcarpetas. */
export function contenidoCarpeta<C extends CarpetaVista, A extends ArticuloVista>(
  arbol: ArbolCatalogo<C, A>,
  id: string,
): { carpetas: C[]; articulos: A[] } {
  const carpetas: C[] = [];
  const articulos = [...(arbol.articulos.get(id) ?? [])];
  for (const s of arbol.subcarpetas.get(id) ?? []) {
    const d = contenidoCarpeta(arbol, s.id);
    carpetas.push(s, ...d.carpetas);
    articulos.push(...d.articulos);
  }
  return { carpetas, articulos };
}

/** Los modelos que se asoman en la carpeta: primero los suyos y luego los de
 *  sus subcarpetas, uno de cada una por vuelta. */
export function vistaCarpeta<C extends CarpetaVista, A extends ArticuloVista>(
  arbol: ArbolCatalogo<C, A>,
  id: string,
  cuantas: number = FOTOS_VISTA_CARPETA,
): A[] {
  const vista = (arbol.articulos.get(id) ?? []).slice(0, cuantas);
  if (vista.length === cuantas) return vista;
  const deCada = (arbol.subcarpetas.get(id) ?? []).map((s) =>
    vistaCarpeta(arbol, s.id, cuantas - vista.length),
  );
  for (let i = 0; i < cuantas; i++) {
    for (const lista of deCada) {
      if (vista.length < cuantas && lista[i]) vista.push(lista[i]!);
    }
  }
  return vista;
}

/** Una carpeta no cabe en sí misma ni en una que tiene dentro. */
export function puedeMoverCarpeta(
  arbol: Pick<ArbolCatalogo, "carpeta" | "padre">,
  id: string,
  destinoId: string | null,
): boolean {
  return !rutaCarpeta(arbol, destinoId).some((c) => c.id === id);
}

/** Solo los modelos de esa categoría y las carpetas que los tienen. */
export function soloCategoria<C extends CarpetaVista, A extends ArticuloVista>(
  arbol: ArbolCatalogo<C, A>,
  categoriaId: string,
): ArbolCatalogo<C, A> {
  const articulos = [...arbol.articulos.values()]
    .flat()
    .filter((a) => a.categoriaId === categoriaId);
  const conAlgo = new Set<string>();
  for (const a of articulos) {
    for (const c of rutaCarpeta(arbol, a.carpetaId)) conAlgo.add(c.id);
  }
  return arbolCatalogo(
    [...arbol.carpeta.values()].filter((c) => conAlgo.has(c.id)),
    articulos,
  );
}

// ---------- Nombres y etiquetas ----------

/** Lo que se lee bajo la foto: su nombre o, si no tiene, su categoría. */
export function nombreArticuloCatalogo(
  a: Pick<ArticuloCatalogo, "nombre">,
  categoria: string | undefined,
): string {
  return a.nombre || categoria || "Modelo";
}

/** Como se le muestra al cliente: "llavero 3pz" → "Llavero 3pz". */
export function conMayuscula(s: string): string {
  return s ? s[0]!.toLocaleUpperCase("es") + s.slice(1) : s;
}

/** Suma a la lista lo que se escribió («gatito, #michi»), sin repetir. */
export function agregarEtiquetas(actuales: readonly string[], texto: string): string[] {
  const lista = [...actuales];
  const claves = new Set(lista.map(normalizarEtiqueta));
  for (const t of texto.split(/[,;\n]/)) {
    const limpia = t.replace(/\s+/g, " ").trim().replace(/^#+\s*/, "");
    const etiqueta = limpia.slice(0, MAX_ETIQUETA_CATALOGO).trim();
    const clave = normalizarEtiqueta(etiqueta);
    if (!clave || claves.has(clave) || lista.length >= MAX_ETIQUETAS_CATALOGO) continue;
    claves.add(clave);
    lista.push(etiqueta);
  }
  return lista;
}

/** Todas las que ya se usan, para sugerirlas al escribir. */
export function etiquetasUsadas(
  cosas: ReadonlyArray<{ etiquetas?: readonly string[] }>,
): string[] {
  const porClave = new Map<string, string>();
  for (const c of cosas) {
    for (const t of c.etiquetas ?? []) {
      const k = normalizarEtiqueta(t);
      if (k && !porClave.has(k)) porClave.set(k, t);
    }
  }
  return [...porClave.values()].sort(porNombre);
}

/** Palabras que ponen solos el teléfono, WhatsApp, el navegador o las páginas
 *  de imágenes. */
const RUIDO_ARCHIVO = new Set(
  ("img image images imagen imagenes dsc dscn dscf pxl mvimg fb wa photo foto picture pic " +
    "screenshot captura de pantalla whatsapp at a la las p m am pm x descarga descargas " +
    "download downloads unnamed untitled sin titulo copia copy received signal edit edited hdr " +
    "burst portrait night scaled mp chrome instagram facebook messenger pinterest chatgpt " +
    "gemini generated pngwing pngegg com www png jpg jpeg webp").split(" "),
);
/** Los meses solo cuentan como fecha si también viene el año. */
const MES_ARCHIVO =
  /^(ene|feb|mar|abr|may|jun|jul|ago|sep|sept|oct|nov|dic|jan|apr|aug|dec)[a-z]*$/;
const RE_UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

/**
 * Nombre de un modelo a partir del de su archivo: "gato_naranja.png" → "Gato
 * naranja". Los automáticos (IMG_2031, "WhatsApp Image 2026-12-30…",
 * "descarga (3)") no dicen nada: quedan vacíos y se muestra la categoría.
 */
export function nombreDeArchivo(archivo: string): string {
  const base = archivo.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{2,5}$/i, "");
  const nombre = base.replace(RE_UUID, " ").replace(/[_\-.\s]+/g, " ").trim();
  const conAnio = /(^|\D)20\d\d/.test(nombre);
  const dice = normalizarTexto(nombre)
    .split(/[^\p{L}\p{N}]+/u)
    // "wa0012" → "wa". Un código como "3f2a9c1e" tampoco es un nombre.
    .map((p) => p.split(/\d+/).filter(Boolean))
    .flatMap((letras) =>
      letras.length > 1 && letras.every((l) => l.length <= 3) ? [] : letras,
    )
    .some((p) => p && !RUIDO_ARCHIVO.has(p) && !(conAnio && MES_ARCHIVO.test(p)));
  return dice ? conMayuscula(nombre).slice(0, MAX_NOMBRE_CATALOGO).trim() : "";
}

/** Qué está mal en el nombre de una carpeta, o null. */
export function validarNombreCarpeta(nombre: string): string | null {
  const n = (nombre ?? "").trim();
  if (!n) return "Escribe el nombre de la carpeta";
  if (n.length > MAX_NOMBRE_CATALOGO) {
    return `El nombre no puede pasar de ${MAX_NOMBRE_CATALOGO} letras`;
  }
  return null;
}

// ---------- Subir una carpeta de la computadora ----------

export type PlanCarpetas = {
  /** Carpeta de la computadora ("Animales/Gatos") → la que ya existe. */
  existentes: Map<string, string>;
  /** Las que hay que crear; cada una después de la que la contiene. */
  nuevas: Array<{ ruta: string; nombre: string; rutaPadre: string | null }>;
};

/** "Animales/Gatos/gato.png" → "Animales/Gatos"; suelto → "". */
export function carpetaDeRuta(ruta: string): string {
  const partes = ruta.split("/").filter(Boolean);
  return partes.slice(0, -1).join("/");
}

/**
 * Qué carpetas hacen falta para subir esos archivos a `destinoId`. Si ya hay
 * una con el mismo nombre se usa esa, como al juntar carpetas en Windows.
 */
export function planCarpetas(
  rutas: readonly string[],
  arbol: ArbolCatalogo,
  destinoId: string | null,
): PlanCarpetas {
  const plan: PlanCarpetas = { existentes: new Map(), nuevas: [] };
  const nuevas = new Set<string>();
  for (const archivo of rutas) {
    const partes = carpetaDeRuta(archivo).split("/").filter(Boolean);
    for (let i = 0; i < partes.length; i++) {
      const ruta = partes.slice(0, i + 1).join("/");
      if (plan.existentes.has(ruta) || nuevas.has(ruta)) continue;
      const rutaPadre = i ? partes.slice(0, i).join("/") : null;
      const nombre = partes[i]!.trim().slice(0, MAX_NOMBRE_CATALOGO).trim() || "Sin nombre";
      const padreId = rutaPadre === null ? destinoId : plan.existentes.get(rutaPadre);
      const ya =
        padreId === undefined
          ? undefined
          : arbol.subcarpetas
              .get(padreId)
              ?.find((c) => normalizarTexto(c.nombre) === normalizarTexto(nombre));
      if (ya) plan.existentes.set(ruta, ya.id);
      else {
        nuevas.add(ruta);
        plan.nuevas.push({ ruta, nombre, rutaPadre });
      }
    }
  }
  return plan;
}

// ---------- Buscador ----------

/** Texto para buscar: sin acentos ni signos y con un espacio antes de cada
 *  palabra. Con signos adentro, la palabra va separada y junta ("k-pop" →
 *  "k pop kpop"); igual los números pegados ("3pz" → "3pz 3 pz"). */
function textoDe(partes: ReadonlyArray<string | undefined>): string {
  const palabras: string[] = [];
  for (const parte of partes) {
    for (const p of normalizarTexto(parte ?? "").split(" ")) {
      const trozos = p.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      if (trozos.length > 1) palabras.push(trozos.join(""));
      for (const t of trozos) {
        palabras.push(t);
        const sueltos = t.match(/\d+|\D+/g) ?? [];
        if (sueltos.length > 1) palabras.push(...sueltos);
      }
    }
  }
  return ` ${palabras.join(" ")}`;
}

/** Cada palabra buscada con sus singulares: "llaveros" también es "llavero". */
function palabrasBuscadas(consulta: string): string[][] {
  return normalizarTexto(consulta)
    .split(/[\s,;/+]+/)
    .map((p) => p.replace(/[^\p{L}\p{N}]+/gu, ""))
    .filter(Boolean)
    .map(formasCategoria);
}

const esta = (texto: string, formas: readonly string[]): boolean =>
  formas.some((f) => texto.includes(` ${f}`));

export type ResultadosCatalogo<C extends CarpetaVista, A extends ArticuloVista> = {
  carpetas: C[];
  articulos: A[];
};

/**
 * Buscador global. Encuentra carpetas por su nombre o sus etiquetas, y modelos
 * por su nombre, sus etiquetas, su categoría o la carpeta donde están (con las
 * etiquetas de ella y de las que la contienen). Con varias palabras tienen que
 * estar todas: "llavero gato" da los llaveros de la carpeta Gatos. Primero lo
 * que lo dice en sí mismo; después, lo que solo está en una carpeta que lo dice.
 * null = no hay nada escrito.
 */
export function crearBuscador<C extends CarpetaVista, A extends ArticuloVista>(
  arbol: ArbolCatalogo<C, A>,
  nombreCategoria: (categoriaId: string) => string | undefined,
): (consulta: string) => ResultadosCatalogo<C, A> | null {
  const deCarpeta = new Map<string | null, { propio: string; todo: string }>([
    [null, { propio: "", todo: "" }],
  ]);
  const recorrer = (id: string | null, arriba: string) => {
    for (const c of arbol.subcarpetas.get(id) ?? []) {
      const propio = textoDe([c.nombre, ...(c.etiquetas ?? [])]);
      deCarpeta.set(c.id, { propio, todo: propio + arriba });
      recorrer(c.id, propio + arriba);
    }
  };
  recorrer(null, "");
  const articulos = [...arbol.articulos].flatMap(([carpetaId, lista]) =>
    lista.map((a) => {
      const propio = textoDe([a.nombre, ...(a.etiquetas ?? []), nombreCategoria(a.categoriaId)]);
      return { a, propio, todo: propio + (deCarpeta.get(carpetaId)?.todo ?? "") };
    }),
  );

  return (consulta) => {
    const palabras = palabrasBuscadas(consulta);
    if (palabras.length === 0) return null;
    const cuantas = (texto: string) => palabras.filter((p) => esta(texto, p)).length;
    const pasan = <T extends { propio: string; todo: string }>(lista: readonly T[]) =>
      lista
        .filter((x) => cuantas(x.todo) === palabras.length)
        .map((x) => ({ x, propias: cuantas(x.propio) }))
        .sort((a, b) => b.propias - a.propias);
    return {
      // Una carpeta que solo está dentro de la buscada no es un resultado.
      carpetas: pasan(
        [...deCarpeta].flatMap(([id, t]) => (id ? [{ ...t, c: arbol.carpeta.get(id)! }] : [])),
      )
        .filter((r) => r.propias > 0)
        .map((r) => r.x.c),
      articulos: pasan(articulos).map((r) => r.x.a),
    };
  };
}

// ---------- Lo que ve el cliente ----------

/** Por qué un modelo no le sale a los clientes, o null si sí le sale. */
export function porQueNoSeVe(
  a: Pick<ArticuloCatalogo, "oculto" | "carpetaId" | "categoriaId">,
  arbol: Pick<ArbolCatalogo, "carpeta" | "padre">,
  categorias: ReadonlyMap<string, Pick<CobroEspecial, "activo">>,
): string | null {
  if (a.oculto) return "Oculto";
  if (rutaCarpeta(arbol, a.carpetaId).some((c) => c.oculta)) return "Carpeta oculta";
  const categoria = categorias.get(a.categoriaId);
  if (!categoria) return "Sin categoría";
  return categoria.activo === false ? "Categoría apagada" : null;
}

/** Una categoría como la ve un cliente. */
export type CategoriaVista = {
  id: string;
  nombre: string;
  /** Lo que ÉL paga por pieza. Falta si admin le apagó los precios. */
  precio?: number;
};

/** Lo que el servidor le manda a la página de cada cliente. */
export type CatalogoCliente = {
  cliente: { telefono: string; nombre: string; alias: string; verPrecios: boolean };
  /** Solo las que tienen modelos a la vista. */
  categorias: CategoriaVista[];
  /** Base de las fotos (ver `urlFotoCatalogo`). */
  fotos: string;
  negocioId: string;
  /** Cambia cuando cambia algo de `contenido`. */
  version: string;
  /** Falta si la página ya tiene esta versión. */
  contenido?: { carpetas: CarpetaVista[]; articulos: ArticuloVista[] };
};

/** Un pedido como lo ve el cliente: sin precios si admin se los apagó. */
export type PedidoVista = Pick<
  PedidoCatalogo,
  "id" | "alias" | "nota" | "estado" | "creadoISO" | "piezas"
> & {
  totalCentavos?: number;
  renglones: Array<Omit<RenglonPedidoCatalogo, "precio"> & { precio?: number }>;
};

// ---------- Contraseña ----------

export const MIN_CLAVE_CATALOGO = 6;
export const MAX_CLAVE_CATALOGO = 60;
const CLAVES_COMUNES = new Set([
  "contraseña", "contrasena", "password", "qwerty", "catalogo", "catálogo", "mayoreo",
  "llavero", "llaveros", "amise123", "abc123", "abcdef",
]);

/** No importan las mayúsculas ni los espacios de las orillas: el teclado del
 *  teléfono los pone solo. */
export function normalizarClaveCatalogo(clave: string): string {
  return (clave ?? "").normalize("NFKC").trim().toLowerCase();
}

/** Qué está mal en la contraseña que elige el cliente, o null. */
export function validarClaveCatalogo(clave: string, telefono = ""): string | null {
  const c = normalizarClaveCatalogo(clave);
  if (c.length < MIN_CLAVE_CATALOGO) {
    return `Usa al menos ${MIN_CLAVE_CATALOGO} letras o números`;
  }
  if (c.length > MAX_CLAVE_CATALOGO) {
    return `Usa máximo ${MAX_CLAVE_CATALOGO} letras o números`;
  }
  const facil =
    new Set(c).size < 3 ||
    "01234567890123456789".includes(c) ||
    "98765432109876543210".includes(c) ||
    telefono.includes(c) ||
    CLAVES_COMUNES.has(c);
  return facil ? "Esa es muy fácil de adivinar: usa otra" : null;
}

/** Lo que se le manda por WhatsApp al darle su acceso. */
export function mensajeAccesoCatalogo(o: {
  nombre: string;
  telefono: string;
  clave: string;
}): string {
  return [
    `Hola, ${o.nombre}. Ya puedes ver nuestro catálogo en línea y mandar tus pedidos:`,
    URL_CATALOGO,
    "",
    `Celular: ${telefonoLegible(o.telefono)}`,
    `Contraseña: ${o.clave}`,
    "",
    "Guárdala bien, es tu entrada. La puedes cambiar en «Mi cuenta».",
  ].join("\n");
}

// ---------- Pedidos ----------

export const ETIQUETA_ESTADO_PEDIDO: Record<EstadoPedidoCatalogo, string> = {
  pendiente: "Pendiente",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

/** Piezas de cada categoría, en el orden del pedido. */
export function piezasPorCategoria(
  renglones: ReadonlyArray<Pick<RenglonPedidoCatalogo, "categoria" | "cantidad">>,
): Array<{ categoria: string; piezas: number }> {
  const piezas = new Map<string, number>();
  for (const r of renglones) {
    piezas.set(r.categoria, (piezas.get(r.categoria) ?? 0) + r.cantidad);
  }
  return [...piezas].map(([categoria, n]) => ({ categoria, piezas: n }));
}

/** «5 Llavero, 2 Portagafete». */
export function resumenPedido(p: {
  renglones: ReadonlyArray<Pick<RenglonPedidoCatalogo, "categoria" | "cantidad">>;
}): string {
  return piezasPorCategoria(p.renglones)
    .map((x) => `${x.piezas} ${conMayuscula(x.categoria)}`)
    .join(", ");
}

/** Pendientes primero el más viejo (es al que le urge); lo demás, el más nuevo. */
export function ordenarPedidos<P extends Pick<PedidoCatalogo, "estado" | "creadoISO">>(
  pedidos: readonly P[],
): P[] {
  const nuevoPrimero = (a: P, b: P) =>
    a.creadoISO < b.creadoISO ? 1 : a.creadoISO > b.creadoISO ? -1 : 0;
  return [...pedidos].sort((a, b) => {
    const pa = a.estado === "pendiente";
    const pb = b.estado === "pendiente";
    if (pa !== pb) return pa ? -1 : 1;
    return pa ? -nuevoPrimero(a, b) : nuevoPrimero(a, b);
  });
}
