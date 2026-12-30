import { useEffect, useMemo, useState } from "react";
import {
  collection,
  deleteField,
  doc,
  increment,
  onSnapshot,
  writeBatch,
  type WriteBatch,
} from "firebase/firestore";
import { deleteObject, ref } from "firebase/storage";
import { STORAGE_URL, db, storage } from "@/firebase/config";
import { trackSnapshot } from "@/lib/firestoreStats";
import { useNegocio } from "@/hooks/useNegocio";
import { useCobrosEspeciales } from "@/features/mayoreo/cobrosEspecialesService";
import {
  arbolCatalogo,
  contenidoCarpeta,
  normalizarTexto,
  paths,
  puedeMoverCarpeta,
  rutaFotoCatalogo,
  urlFotoCatalogo,
  type ArbolCatalogo,
  type ArticuloCatalogo,
  type CarpetaCatalogo,
  type CobroEspecial,
  type TamanoFotoCatalogo,
} from "@shared";

/**
 * Carpetas y modelos del catálogo en línea de mayoreo. Los escribe solo admin
 * (reglas); al cliente se los da el servidor.
 */
export type CatalogoAdmin = {
  arbol: ArbolCatalogo;
  carpetas: CarpetaCatalogo[];
  articulos: ArticuloCatalogo[];
  articulo: ReadonlyMap<string, ArticuloCatalogo>;
  /** Los cobros especiales, también los apagados. */
  categorias: ReadonlyMap<string, CobroEspecial>;
  cobros: CobroEspecial[];
  loading: boolean;
  error: string | null;
};

const porCreacion = (a: ArticuloCatalogo, b: ArticuloCatalogo) =>
  a.creadoISO < b.creadoISO ? -1 : a.creadoISO > b.creadoISO ? 1 : a.id < b.id ? -1 : 1;

export function useCatalogo(): CatalogoAdmin {
  const { negocioId } = useNegocio();
  const { cobros, loading: cargandoCobros } = useCobrosEspeciales();
  const [carpetas, setCarpetas] = useState<CarpetaCatalogo[] | null>(null);
  const [articulos, setArticulos] = useState<ArticuloCatalogo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!negocioId) return;
    const falla = (e: Error) => {
      console.error("useCatalogo error:", e);
      setError(e.message);
    };
    const dejar = [
      onSnapshot(
        collection(db, paths.carpetasCatalogoCol(negocioId)),
        (snap) => {
          trackSnapshot(snap);
          setCarpetas(snap.docs.map((d) => d.data() as CarpetaCatalogo));
        },
        falla,
      ),
      onSnapshot(
        collection(db, paths.articulosCatalogoCol(negocioId)),
        (snap) => {
          trackSnapshot(snap);
          setArticulos(snap.docs.map((d) => d.data() as ArticuloCatalogo).sort(porCreacion));
        },
        falla,
      ),
    ];
    return () => dejar.forEach((d) => d());
  }, [negocioId]);

  return useMemo(
    () => ({
      arbol: arbolCatalogo(carpetas ?? [], articulos ?? []),
      carpetas: carpetas ?? [],
      articulos: articulos ?? [],
      articulo: new Map((articulos ?? []).map((a) => [a.id, a])),
      categorias: new Map(cobros.map((c) => [c.id, c])),
      cobros,
      loading: !error && (carpetas === null || articulos === null || cargandoCobros),
      error,
    }),
    [carpetas, articulos, cobros, cargandoCobros, error],
  );
}

export function fotoCatalogo(
  negocioId: string,
  fotoId: string,
  tamano: TamanoFotoCatalogo = "mini",
): string {
  return urlFotoCatalogo(STORAGE_URL, negocioId, fotoId, tamano);
}

// ---------- Escribir ----------

/** Firestore acepta 500 por lote; aquí va uno más, el de la versión. */
const MAX_LOTE = 400;

const refCarpeta = (negocioId: string, id: string) =>
  doc(db, paths.carpetasCatalogoCol(negocioId), id);
const refArticulo = (negocioId: string, id: string) =>
  doc(db, paths.articulosCatalogoCol(negocioId), id);

/**
 * El único camino para escribir en el catálogo: cada lote sube también la
 * versión, que es como el servidor se entera de que cambió algo.
 */
async function escribir(
  negocioId: string,
  cambios: ReadonlyArray<(lote: WriteBatch) => void>,
): Promise<void> {
  for (let i = 0; i < cambios.length; i += MAX_LOTE) {
    const lote = writeBatch(db);
    for (const cambio of cambios.slice(i, i + MAX_LOTE)) cambio(lote);
    lote.set(
      doc(db, paths.versionCatalogo(negocioId)),
      { version: increment(1) },
      { merge: true },
    );
    await lote.commit();
  }
}

export type CambioCatalogo =
  | { carpeta: string; cambios: Partial<Omit<CarpetaCatalogo, "id" | "creadoISO">> }
  | { articulo: string; cambios: Partial<Omit<ArticuloCatalogo, "id" | "creadoISO">> };

/** Lo que se quita (sin ocultar, sin imagen) se borra del documento. */
const limpiar = (cambios: object) =>
  Object.fromEntries(
    Object.entries(cambios).map(([k, v]) => [
      k,
      v === false || (k === "imagen" && !v) ? deleteField() : v,
    ]),
  );

export function guardarCambios(
  negocioId: string,
  cambios: readonly CambioCatalogo[],
): Promise<void> {
  return escribir(
    negocioId,
    cambios.map((c) => (lote) => {
      const destino =
        "carpeta" in c ? refCarpeta(negocioId, c.carpeta) : refArticulo(negocioId, c.articulo);
      lote.update(destino, limpiar(c.cambios));
    }),
  );
}

export const nuevoIdCatalogo = (negocioId: string): string =>
  doc(collection(db, paths.articulosCatalogoCol(negocioId))).id;

export function crearCarpetas(
  negocioId: string,
  nuevas: ReadonlyArray<Omit<CarpetaCatalogo, "creadoISO">>,
): Promise<void> {
  const creadoISO = new Date().toISOString();
  return escribir(
    negocioId,
    nuevas.map((c) => (lote) => {
      lote.set(refCarpeta(negocioId, c.id), { ...c, creadoISO });
    }),
  );
}

export function crearArticulos(
  negocioId: string,
  nuevos: readonly ArticuloCatalogo[],
): Promise<void> {
  return escribir(
    negocioId,
    nuevos.map((a) => (lote) => {
      lote.set(refArticulo(negocioId, a.id), a);
    }),
  );
}

/** Esas carpetas y esos modelos, con todo lo que tienen dentro. */
export function todoDe(
  arbol: ArbolCatalogo,
  ids: ReadonlySet<string>,
): { carpetas: CarpetaCatalogo[]; articulos: ArticuloCatalogo[] } {
  const carpetas = new Map<string, CarpetaCatalogo>();
  const articulos = new Map<string, ArticuloCatalogo>();
  for (const lista of arbol.articulos.values()) {
    for (const a of lista) if (ids.has(a.id)) articulos.set(a.id, a);
  }
  for (const id of ids) {
    const c = arbol.carpeta.get(id);
    if (!c) continue;
    carpetas.set(id, c);
    const dentro = contenidoCarpeta(arbol, id);
    for (const s of dentro.carpetas) carpetas.set(s.id, s);
    for (const a of dentro.articulos) articulos.set(a.id, a);
  }
  return { carpetas: [...carpetas.values()], articulos: [...articulos.values()] };
}

/**
 * Borra los modelos y luego las carpetas: si se corta a la mitad, no queda
 * nada suelto. De Storage se quita la foto grande; la mini se queda porque la
 * usan los pedidos ya hechos y las carpetas que la tengan de imagen.
 */
export async function borrarDelCatalogo(
  negocioId: string,
  { carpetas, articulos }: ReturnType<typeof todoDe>,
): Promise<void> {
  await escribir(negocioId, [
    ...articulos.map((a) => (lote: WriteBatch) => {
      lote.delete(refArticulo(negocioId, a.id));
    }),
    ...carpetas.map((c) => (lote: WriteBatch) => {
      lote.delete(refCarpeta(negocioId, c.id));
    }),
  ]);
  for (const a of articulos) await borrarFotoGrande(negocioId, a.foto);
}

/** Lleva carpetas y modelos a otra carpeta (null = el inicio). */
export async function moverEnCatalogo(
  negocioId: string,
  arbol: ArbolCatalogo,
  ids: Iterable<string>,
  destinoId: string | null,
): Promise<number> {
  const cambios: CambioCatalogo[] = [];
  const vecinas = new Set(
    (arbol.subcarpetas.get(destinoId) ?? []).map((c) => normalizarTexto(c.nombre)),
  );
  for (const id of ids) {
    const c = arbol.carpeta.get(id);
    if (!c) {
      cambios.push({ articulo: id, cambios: { carpetaId: destinoId } });
      continue;
    }
    if (arbol.padre.get(id) === destinoId) continue;
    if (!puedeMoverCarpeta(arbol, id, destinoId)) {
      throw new Error(`«${c.nombre}» no cabe dentro de sí misma`);
    }
    const nombre = normalizarTexto(c.nombre);
    if (vecinas.has(nombre)) {
      throw new Error(`Ahí ya hay una carpeta «${c.nombre}»: cámbiale el nombre a una`);
    }
    vecinas.add(nombre);
    cambios.push({ carpeta: id, cambios: { padreId: destinoId } });
  }
  await guardarCambios(negocioId, cambios);
  return cambios.length;
}

export function textoError(e: unknown): string {
  const { code, message } = e as { code?: string; message?: string };
  if (code?.endsWith("not-found")) return "Alguien más lo borró. Cierra y vuelve a intentar.";
  if (code?.endsWith("permission-denied") || code?.endsWith("unauthorized")) {
    return "Tu cuenta no tiene permiso para esto.";
  }
  if (code?.endsWith("unavailable") || code?.endsWith("retry-limit-exceeded")) {
    return "Se cortó el internet. Vuelve a intentar.";
  }
  return message ?? "No se pudo guardar. Vuelve a intentar.";
}

export async function borrarFotoGrande(negocioId: string, fotoId: string): Promise<void> {
  try {
    await deleteObject(ref(storage, rutaFotoCatalogo(negocioId, fotoId, "grande")));
  } catch (e) {
    console.warn("No se pudo borrar la foto", fotoId, e);
  }
}
