import {
  carpetaDeRuta,
  nombreDeArchivo,
  planCarpetas,
  type ArbolCatalogo,
  type ArticuloCatalogo,
} from "@shared";
import { crearArticulos, crearCarpetas, nuevoIdCatalogo, textoError } from "./catalogoService";
import { subirFotoCatalogo, type ArchivoSubir } from "./fotos";

const A_LA_VEZ = 3;
/** Los modelos se guardan de 10 en 10: se van viendo mientras suben. */
const POR_LOTE = 10;

export type ErrorSubida = ArchivoSubir & { motivo: string };

const claveArchivo = (f: File) => `${f.name}|${f.size}`;

/** Las que ya están en su carpeta (mismo archivo) no se vuelven a subir. */
export function separarRepetidos(
  archivos: readonly ArchivoSubir[],
  arbol: ArbolCatalogo,
  destinoId: string | null,
): { nuevos: ArchivoSubir[]; repetidos: number } {
  const { existentes } = planCarpetas(archivos.map((a) => a.ruta), arbol, destinoId);
  const yaEstan = new Map<string, Set<string | undefined>>();
  const nuevos = archivos.filter(({ archivo, ruta }) => {
    const carpeta = carpetaDeRuta(ruta);
    if (carpeta && !existentes.has(carpeta)) return true;
    let claves = yaEstan.get(carpeta);
    if (!claves) {
      const id = carpeta ? existentes.get(carpeta)! : destinoId;
      claves = new Set((arbol.articulos.get(id) ?? []).map((a) => a.archivo));
      yaEstan.set(carpeta, claves);
    }
    return !claves.has(claveArchivo(archivo));
  });
  return { nuevos, repetidos: archivos.length - nuevos.length };
}

/**
 * Sube las fotos a `destinoId`, creando las carpetas que falten. Lo que falla
 * se devuelve para reintentarlo; lo demás ya quedó.
 */
export async function subirArchivos(o: {
  negocioId: string;
  arbol: ArbolCatalogo;
  destinoId: string | null;
  archivos: readonly ArchivoSubir[];
  categoriaId: string;
  etiquetas: string[];
  alAvanzar: (terminados: number) => void;
  detenido: () => boolean;
}): Promise<{ subidos: number; errores: ErrorSubida[]; sinSubir: ArchivoSubir[] }> {
  const { negocioId, arbol, destinoId } = o;
  const plan = planCarpetas(o.archivos.map((a) => a.ruta), arbol, destinoId);
  const carpetaId = new Map<string, string | null>([["", destinoId], ...plan.existentes]);
  const nuevas = plan.nuevas.map((n) => {
    const id = nuevoIdCatalogo(negocioId);
    carpetaId.set(n.ruta, id);
    return {
      id,
      nombre: n.nombre,
      padreId: carpetaId.get(n.rutaPadre ?? "") ?? null,
      etiquetas: [],
    };
  });
  if (nuevas.length > 0) await crearCarpetas(negocioId, nuevas);

  const inicio = Date.now();
  const errores: ErrorSubida[] = [];
  const listos: Array<{ origen: ArchivoSubir; articulo: ArticuloCatalogo }> = [];
  let siguiente = 0;
  let subidos = 0;
  let terminados = 0;

  const guardar = async () => {
    const lote = listos.splice(0);
    if (lote.length === 0) return;
    try {
      await crearArticulos(negocioId, lote.map((x) => x.articulo));
      subidos += lote.length;
    } catch (e) {
      errores.push(...lote.map((x) => ({ ...x.origen, motivo: textoError(e) })));
    }
  };
  const trabajar = async () => {
    while (siguiente < o.archivos.length && !o.detenido()) {
      const i = siguiente++;
      const origen = o.archivos[i]!;
      try {
        const foto = await subirFotoCatalogo(negocioId, origen.archivo);
        listos.push({
          origen,
          articulo: {
            id: nuevoIdCatalogo(negocioId),
            nombre: nombreDeArchivo(origen.archivo.name),
            carpetaId: carpetaId.get(carpetaDeRuta(origen.ruta)) ?? null,
            categoriaId: o.categoriaId,
            etiquetas: o.etiquetas,
            foto,
            archivo: claveArchivo(origen.archivo),
            // Uno por milisegundo: conservan el orden de la computadora.
            creadoISO: new Date(inicio + i).toISOString(),
          },
        });
        if (listos.length >= POR_LOTE) await guardar();
      } catch (e) {
        errores.push({ ...origen, motivo: textoError(e) });
      }
      o.alAvanzar(++terminados);
    }
  };
  await Promise.all(Array.from({ length: A_LA_VEZ }, trabajar));
  await guardar();
  return { subidos, errores, sinSubir: o.archivos.slice(siguiente) };
}
