import {
  coincidePalabras,
  normalizarTexto,
  palabrasDeConsulta,
  type Articulo,
  type ArticuloSubvariacion,
  type Categoria,
  type Genero,
  type Subcategoria,
} from "@shared";

// ============================================================
// Búsqueda de la sección Artículos (la ventana y la lista)
// ============================================================
// Puro (sin Firestore ni React). Una palabra cuenta esté donde esté: al
// principio, en medio o al final, con o sin acentos. Salen TODOS los que
// coinciden: aquí no hay tope.
// ============================================================

/** Nombres por id: también se busca por la categoría y el género. */
export type NombresClasificacion = {
  categoria: ReadonlyMap<string, string>;
  subcategoria: ReadonlyMap<string, string>;
  genero: ReadonlyMap<string, string>;
};

export function nombresClasificacion(
  categorias: readonly Categoria[],
  subcategorias: readonly Subcategoria[],
  generos: readonly Genero[],
): NombresClasificacion {
  return {
    categoria: new Map(categorias.map((c) => [c.categoriaId, c.nombre])),
    subcategoria: new Map(subcategorias.map((sc) => [sc.subcategoriaId, sc.nombre])),
    genero: new Map(generos.map((g) => [g.generoId, g.nombre])),
  };
}

/** Un artículo con sus textos ya listos para comparar. */
export type ArticuloIndexado = {
  articulo: Articulo;
  nombre: string;
  /** Todo lo del artículo, sin sus variaciones. */
  texto: string;
  variaciones: { variacion: ArticuloSubvariacion; texto: string }[];
  /** Propia o de alguna de sus variaciones. */
  conFoto: boolean;
};

const juntar = (partes: (string | undefined)[]) =>
  normalizarTexto(partes.filter(Boolean).join(" "));

export function indexarArticulos(
  articulos: readonly Articulo[],
  nombres: NombresClasificacion,
): ArticuloIndexado[] {
  return articulos.map((a) => {
    const subs = a.subvariaciones ?? [];
    return {
      articulo: a,
      nombre: normalizarTexto(a.nombre ?? ""),
      texto: juntar([
        a.nombre,
        a.sigla,
        a.id,
        a.referencia,
        ...(a.etiquetas ?? []),
        nombres.categoria.get(a.categoriaId ?? ""),
        nombres.subcategoria.get(a.subcategoriaId ?? ""),
        nombres.genero.get(a.generoId ?? ""),
      ]),
      variaciones: subs.map((v) => ({
        variacion: v,
        texto: juntar([v.nombre, v.codigo, v.codigoBarras, v.referencia]),
      })),
      conFoto: !!a.imagenUrl || subs.some((v) => !!v.imagenUrl),
    };
  });
}

/**
 * Qué coincide con todas las palabras: el artículo (`true`), solo algunas de
 * sus variaciones, o nada (`false`). Lo que no trae el artículo lo debe traer
 * la variación: «llavero stitch» son las variaciones de Stitch de un llavero.
 */
export function coincidencia(
  ix: ArticuloIndexado,
  palabras: readonly string[],
): true | ArticuloSubvariacion[] | false {
  const faltan = palabras.filter((p) => !ix.texto.includes(p));
  if (faltan.length === 0) return true;
  const solo = ix.variaciones
    .filter((v) => coincidePalabras(v.texto, faltan))
    .map((v) => v.variacion);
  return solo.length > 0 && solo;
}

export type ResultadoBusqueda = {
  articulo: Articulo;
  conFoto: boolean;
  /** Las únicas variaciones que coinciden; `null` si coincide el artículo. */
  solo: ArticuloSubvariacion[] | null;
  /** 0: por su nombre. 1: por una variación. 2: por su referencia, código,
   *  etiqueta o categoría. */
  orden: 0 | 1 | 2;
};

/**
 * Todos los artículos que coinciden: primero por nombre y, dentro de cada
 * grupo, los que tienen foto. Lo demás queda como venga el índice
 * (alfabético). Sin palabras no hay resultados.
 */
export function buscarArticulos(
  indice: readonly ArticuloIndexado[],
  consulta: string,
): ResultadoBusqueda[] {
  const palabras = palabrasDeConsulta(consulta);
  if (palabras.length === 0) return [];
  const out: ResultadoBusqueda[] = [];
  for (const ix of indice) {
    const c = coincidencia(ix, palabras);
    if (!c) continue;
    out.push({
      articulo: ix.articulo,
      conFoto: ix.conFoto,
      solo: c === true ? null : c,
      orden: c !== true ? 1 : coincidePalabras(ix.nombre, palabras) ? 0 : 2,
    });
  }
  return out.sort((a, b) => a.orden - b.orden || Number(b.conFoto) - Number(a.conFoto));
}

/** El artículo (o la variación) de un código escrito tal cual, como lo manda
 *  un lector de etiquetas. */
export function articuloConCodigo(
  indice: readonly ArticuloIndexado[],
  consulta: string,
): { articulo: Articulo; variacion?: ArticuloSubvariacion } | null {
  const c = consulta.trim();
  if (!c) return null;
  for (const { articulo, variaciones } of indice) {
    if (articulo.id === c) return { articulo };
    const v = variaciones.find(
      ({ variacion }) => variacion.codigo === c || variacion.codigoBarras === c,
    );
    if (v) return { articulo, variacion: v.variacion };
  }
  return null;
}

/** Su ficha; con variación, abierta en ella (`?sub=`). */
export function rutaArticulo(a: Articulo, v?: ArticuloSubvariacion): string {
  const ficha = `/articulos/${a.soloMayoreo ? "mayoreo/" : ""}${a.id}`;
  return v?.codigo ? `${ficha}?sub=${encodeURIComponent(v.codigo)}` : ficha;
}
